-- ============================================================================
-- Migration 027: Hardened Winner/Loser Settlement States, Atomic On-Chain Claims,
-- Self-Healing Rollback Trigger, and Salted Privacy Identifiers
-- ============================================================================

-- 1. Extend prediction_wagers with explicit claim states and withdrawal linkage
alter table finance.prediction_wagers
  add column if not exists claim_status text not null default 'unclaimed'
    check (claim_status in ('unclaimed', 'claiming', 'claimed', 'forfeited', 'refunded'));

alter table finance.prediction_wagers
  add column if not exists claim_withdrawal_id uuid references finance.withdrawals(id);

alter table finance.prediction_wagers
  add column if not exists claim_signature text;

alter table finance.prediction_wagers
  add column if not exists claimed_at timestamptz;

alter table finance.prediction_wagers
  add column if not exists claim_destination text
    check (claim_destination is null or claim_destination ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');

-- Indexes for high-throughput claim queries and worker lookups
create index if not exists idx_prediction_wagers_claims
  on finance.prediction_wagers(battle_id, user_id, claim_status);

create index if not exists idx_prediction_wagers_withdrawal
  on finance.prediction_wagers(claim_withdrawal_id)
  where claim_withdrawal_id is not null;

-- Backfill existing rows to establish valid state invariants
update finance.prediction_wagers
set claim_status = case
  when status = 'won' then 'unclaimed'
  when status = 'lost' then 'forfeited'
  when status in ('refunded', 'cancelled') then 'refunded'
  else 'unclaimed'
end
where claim_status is null or claim_status = 'unclaimed';

-- 2. Strict Receipt Integrity Predicate with Claim Invariants
create or replace function finance.prediction_wager_receipt_valid(w finance.prediction_wagers) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from finance.prediction_markets m
    join finance.accounts u on u.asset = w.asset and u.purpose = 'user' and u.owner_id = w.user_id
    join finance.accounts p on p.id = m.account_id
    where m.battle_id = w.battle_id
      and m.asset = w.asset
      and finance.transfer_matches(w.wager_transfer_id, w.asset, w.amount, 'prediction_wager', 'pred_wager:' || w.battle_id || ':' || w.id, u.id, p.id)
      and (
        (w.status = 'active' and w.payout_amount = 0 and w.payout_transfer_id is null and w.claim_status = 'unclaimed')
        or
        (w.status = 'lost' and w.payout_amount = 0 and w.payout_transfer_id is null and w.claim_status in ('unclaimed', 'forfeited'))
        or
        (w.status = 'won' and w.payout_amount > 0 and w.payout_transfer_id is not null and
         w.claim_status in ('unclaimed', 'claiming', 'claimed') and
         finance.transfer_matches(w.payout_transfer_id, w.asset, w.payout_amount, 'prediction_payout', 'pred_payout:' || w.battle_id || ':' || w.id, p.id, u.id))
        or
        (w.status = 'refunded' and w.payout_amount = w.amount and w.payout_transfer_id is not null and
         w.claim_status in ('unclaimed', 'refunded') and
         finance.transfer_matches(w.payout_transfer_id, w.asset, w.amount, 'prediction_refund', 'pred_refund:' || w.battle_id || ':' || w.id, p.id, u.id))
        or
        (w.status = 'cancelled' and w.claim_status in ('unclaimed', 'refunded'))
      )
  );
$$;

-- 2b. Authoritative Refund Prediction Market with Claim Status
create or replace function finance.refund_prediction_market(p_battle uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m finance.prediction_markets;
  w finance.prediction_wagers;
  v_user_account uuid;
  v_refund_transfer uuid;
  v_refunded_count integer := 0;
begin
  for m in select * from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked') for update loop
    for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and status = 'active' order by created_at loop
      v_user_account := finance.account(w.asset, 'user', w.user_id::text, w.user_id);
      v_refund_transfer := finance.post(
        'pred_refund:' || p_battle || ':' || w.id,
        m.account_id,
        v_user_account,
        w.amount,
        'prediction_refund'
      );

      update finance.prediction_wagers
      set status = 'refunded',
          claim_status = 'refunded',
          payout_amount = w.amount,
          payout_transfer_id = v_refund_transfer,
          settled_at = clock_timestamp()
      where id = w.id;

      v_refunded_count := v_refunded_count + 1;
    end loop;

    update finance.prediction_markets
    set status = 'cancelled',
        settled_at = clock_timestamp()
    where battle_id = p_battle and asset = m.asset;
  end loop;

  perform finance.assert_prediction_funding(p_battle);
  return v_refunded_count;
end $$;

-- 3. Self-Healing Synchronized Claim State Trigger on finance.withdrawals
create or replace function finance.sync_prediction_wager_claim_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if NEW.state in ('signed', 'confirmed') then
    update finance.prediction_wagers
    set claim_status = case when NEW.state = 'confirmed' then 'claimed' else 'claiming' end,
        claim_signature = coalesce(NEW.signature, claim_signature)
    where claim_withdrawal_id = NEW.id;
  elsif NEW.state = 'cancelled' then
    -- Rollback claim state on cancellation or timeout to prevent stranded funds
    update finance.prediction_wagers
    set claim_status = 'unclaimed',
        claim_withdrawal_id = null
    where claim_withdrawal_id = NEW.id;
  end if;
  return NEW;
end $$;

drop trigger if exists sync_prediction_wager_claim_state on finance.withdrawals;
create trigger sync_prediction_wager_claim_state
  after update on finance.withdrawals
  for each row execute function finance.sync_prediction_wager_claim_state();

-- 4. Authoritative Atomic Wager Claim Function
create or replace function finance.claim_prediction_wager(
  p_wager_id uuid,
  p_destination text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_wager finance.prediction_wagers;
  v_dest text;
  v_withdrawal_id uuid;
  v_net_payout bigint;
  v_fee bigint := 5000;
  v_user_balance bigint;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_wager_id is null then raise exception 'invalid_wager_id'; end if;

  -- 1. Row-level exclusive lock on wager slip
  select * into v_wager from finance.prediction_wagers where id = p_wager_id for update;
  if not found then raise exception 'wager_not_found'; end if;
  if v_wager.user_id <> v_user then raise exception 'unauthorized'; end if;
  if v_wager.status <> 'won' then raise exception 'wager_not_won'; end if;
  if v_wager.claim_status <> 'unclaimed' then raise exception 'wager_already_claimed'; end if;
  if v_wager.asset not in ('SOL', 'SOL_DEVNET') then raise exception 'unsupported_claim_asset'; end if;

  -- 2. Resolve destination address
  v_dest := p_destination;
  if v_dest is null then
    select replace(replace(provider_id, 'web3:solana:', ''), 'solana:', '') into v_dest
    from auth.identities
    where user_id = v_user and provider in ('solana', 'web3')
    limit 1;
  end if;

  if v_dest is null or not finance.solana_base58(v_dest, 32) then
    raise exception 'invalid_destination_address';
  end if;

  -- 3. Verify destination is an authenticated identity of this user
  perform finance.require_solana_identity(v_user, v_dest);

  -- 4. Bound against user's current ledger balance
  select balance into v_user_balance from finance.accounts
  where owner_id = v_user and asset = v_wager.asset and purpose = 'user';

  if coalesce(v_user_balance, 0) < v_wager.payout_amount then
    raise exception 'insufficient_funds';
  end if;

  if v_wager.payout_amount <= v_fee then
    raise exception 'payout_insufficient_for_fee';
  end if;

  v_net_payout := v_wager.payout_amount - v_fee;
  v_withdrawal_id := gen_random_uuid();

  -- 5. Atomically reserve outbox withdrawal lease
  perform finance.request_sol_withdrawal(v_withdrawal_id, v_wager.asset, v_dest, v_net_payout);

  -- 6. Atomically update wager claim record
  update finance.prediction_wagers
  set claim_status = 'claiming',
      claim_withdrawal_id = v_withdrawal_id,
      claimed_at = clock_timestamp(),
      claim_destination = v_dest
  where id = p_wager_id;

  return jsonb_build_object(
    'success', true,
    'wager_id', p_wager_id,
    'withdrawal_id', v_withdrawal_id,
    'amount_lamports', v_net_payout,
    'fee_lamports', v_fee,
    'destination', v_dest,
    'status', 'queued'
  );
end $$;

grant execute on function finance.claim_prediction_wager(uuid, text) to authenticated, service_role;

-- 5. Batch Claim for All Unclaimed Wagers on a Battle
create or replace function finance.claim_battle_prediction_wagers(
  p_battle uuid,
  p_asset text default 'SOL_DEVNET',
  p_destination text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  w record;
  v_claimed jsonb[] := array[]::jsonb[];
  v_res jsonb;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_battle is null then raise exception 'invalid_battle_id'; end if;

  for w in
    select id from finance.prediction_wagers
    where battle_id = p_battle and user_id = v_user and asset = p_asset and status = 'won' and claim_status = 'unclaimed'
    order by created_at
  loop
    v_res := finance.claim_prediction_wager(w.id, p_destination);
    v_claimed := array_append(v_claimed, v_res);
  end loop;

  return jsonb_build_object(
    'success', true,
    'battle_id', p_battle,
    'claimed_count', array_length(v_claimed, 1),
    'claims', to_jsonb(v_claimed)
  );
end $$;

grant execute on function finance.claim_battle_prediction_wagers(uuid, text, text) to authenticated, service_role;

-- 6. Hardened Salted Pseudonymous User Alias
create or replace function finance.public_user_alias(p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_raw text;
  v_wallet text;
begin
  if p_user is null then return 'Anonymous'; end if;

  select provider_id into v_raw
  from auth.identities
  where user_id = p_user and provider in ('solana', 'web3')
  limit 1;

  if v_raw is not null then
    v_wallet := replace(replace(v_raw, 'web3:solana:', ''), 'solana:', '');
    if length(v_wallet) >= 8 and finance.solana_base58(v_wallet, 32) then
      return substr(v_wallet, 1, 4) || '...' || substr(v_wallet, length(v_wallet) - 3, 4);
    end if;
  end if;

  -- Cryptographically salted SHA-256 prevents internal auth UUID substring leakage
  return 'Player #' || substr(encode(sha256((p_user::text || 'dreambees_privacy_salt_v1')::bytea), 'hex'), 1, 6);
end $$;

-- 7. Updated settle_prediction_market with Authoritative Winner/Loser Claim States
create or replace function finance.settle_prediction_market(
  p_battle uuid,
  p_winning_side text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m finance.prediction_markets;
  w finance.prediction_wagers;
  v_win_staked bigint;
  v_active_staked bigint;
  v_distributable bigint;
  v_fee bigint;
  v_payout bigint;
  v_total_paid bigint := 0;
  v_settled_count integer := 0;
  v_winners_count integer := 0;
  v_losers_count integer := 0;
  v_rem bigint;
  v_fee_acc uuid;
  v_user_account uuid;
  v_payout_transfer uuid;
  v_digest text;
begin
  if p_battle is null or p_winning_side is null or p_winning_side not in ('A', 'B', 'TIE') then
    raise exception 'invalid_settlement_params';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('pred_market:' || p_battle::text, 0));

  for m in select * from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked') for update loop
    if p_winning_side = 'TIE' then
      v_digest := encode(
        sha256((p_battle::text || ':' || m.asset || ':TIE:' || m.total_staked::text || ':0:0:0')::bytea),
        'hex'
      );

      perform finance.refund_prediction_market(p_battle);

      insert into finance.prediction_settlements (
        battle_id, asset, winning_side, total_staked, staked_winner, staked_loser,
        distributable_pool, total_payout, platform_rake, dust_amount,
        winners_count, losers_count, settlement_digest
      ) values (
        p_battle, m.asset, 'TIE', m.total_staked, 0, m.total_staked,
        0, m.total_staked, 0, 0,
        0, (select count(*)::integer from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and status = 'refunded'),
        v_digest
      ) on conflict (settlement_digest) do nothing;

      return 0;
    end if;

    select coalesce(sum(amount), 0) into v_win_staked
    from finance.prediction_wagers
    where battle_id = p_battle and asset = m.asset and target_side = p_winning_side and status = 'active';

    select coalesce(sum(amount), 0) into v_active_staked
    from finance.prediction_wagers
    where battle_id = p_battle and asset = m.asset and status = 'active';

    -- Edge case: zero winners -> 100% refund safeguard
    if v_win_staked = 0 or v_active_staked = 0 then
      for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and status = 'active' loop
        v_user_account := finance.account(w.asset, 'user', w.user_id::text, w.user_id);
        v_payout_transfer := finance.post(
          'pred_refund:' || p_battle || ':' || w.id,
          m.account_id,
          v_user_account,
          w.amount,
          'prediction_refund'
        );
        update finance.prediction_wagers
        set status = 'refunded',
            claim_status = 'refunded',
            payout_amount = w.amount,
            payout_transfer_id = v_payout_transfer,
            settled_at = clock_timestamp()
        where id = w.id;
        v_settled_count := v_settled_count + 1;
      end loop;

      update finance.prediction_markets
      set status = 'cancelled', settled_at = clock_timestamp()
      where battle_id = p_battle and asset = m.asset;

      v_digest := encode(
        sha256((p_battle::text || ':' || m.asset || ':ZERO_WINNERS:' || m.total_staked::text || ':0:0:0')::bytea),
        'hex'
      );

      insert into finance.prediction_settlements (
        battle_id, asset, winning_side, total_staked, staked_winner, staked_loser,
        distributable_pool, total_payout, platform_rake, dust_amount,
        winners_count, losers_count, settlement_digest
      ) values (
        p_battle, m.asset, p_winning_side, m.total_staked, 0, m.total_staked,
        0, m.total_staked, 0, 0,
        0, v_settled_count, v_digest
      ) on conflict (settlement_digest) do nothing;

      continue;
    end if;

    -- Parimutuel Rake Calculation with Capital Preservation Bound
    v_fee := floor(v_active_staked * m.fee_bps / 10000)::bigint;
    if v_active_staked - v_fee < v_win_staked then
      v_fee := greatest(0, v_active_staked - v_win_staked);
    end if;
    v_distributable := v_active_staked - v_fee;

    v_total_paid := 0;
    v_winners_count := 0;
    v_losers_count := 0;

    -- 1. Pro-Rata Distribution to Winners
    for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and target_side = p_winning_side and status = 'active' order by id loop
      v_payout := floor((w.amount::numeric * v_distributable::numeric) / v_win_staked::numeric)::bigint;
      v_total_paid := v_total_paid + v_payout;
      v_winners_count := v_winners_count + 1;
      v_user_account := finance.account(w.asset, 'user', w.user_id::text, w.user_id);

      v_payout_transfer := finance.post(
        'pred_payout:' || p_battle || ':' || w.id,
        m.account_id,
        v_user_account,
        v_payout,
        'prediction_payout'
      );

      update finance.prediction_wagers
      set status = 'won',
          claim_status = 'unclaimed',
          payout_amount = v_payout,
          payout_transfer_id = v_payout_transfer,
          settled_at = clock_timestamp()
      where id = w.id;

      v_settled_count := v_settled_count + 1;
    end loop;

    -- 2. Mark Losers authoritatively as forfeited
    for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and target_side <> p_winning_side and status = 'active' loop
      update finance.prediction_wagers
      set status = 'lost',
          claim_status = 'forfeited',
          payout_amount = 0,
          settled_at = clock_timestamp()
      where id = w.id;

      v_losers_count := v_losers_count + 1;
      v_settled_count := v_settled_count + 1;
    end loop;

    -- 3. Sweep platform fee rake + rounding dust
    select balance into v_rem from finance.accounts where id = m.account_id;
    if v_rem > 0 then
      v_fee_acc := finance.account(m.asset, 'fees', 'platform');
      perform finance.post('pred_rake:' || p_battle || ':' || m.asset, m.account_id, v_fee_acc, v_rem, 'prediction_rake');
    end if;

    update finance.prediction_markets
    set status = 'settled',
        winning_side = p_winning_side,
        total_payout = v_total_paid,
        total_fee = coalesce(v_rem, 0),
        settled_at = clock_timestamp()
    where battle_id = p_battle and asset = m.asset;

    -- 4. Record Verifiable Settlement Manifest
    v_digest := encode(
      sha256(
        (p_battle::text || ':' || m.asset || ':' || p_winning_side || ':' || m.total_staked::text || ':' || v_total_paid::text || ':' || v_fee::text || ':' || coalesce(v_rem, 0)::text)::bytea
      ),
      'hex'
    );

    insert into finance.prediction_settlements (
      battle_id, asset, winning_side, total_staked, staked_winner, staked_loser,
      distributable_pool, total_payout, platform_rake, dust_amount,
      winners_count, losers_count, settlement_digest
    ) values (
      p_battle, m.asset, p_winning_side, m.total_staked, v_win_staked, (v_active_staked - v_win_staked),
      v_distributable, v_total_paid, v_fee, coalesce(v_rem, 0) - v_fee,
      v_winners_count, v_losers_count, v_digest
    ) on conflict (settlement_digest) do nothing;
  end loop;

  perform finance.assert_prediction_funding(p_battle);
  return v_settled_count;
end $$;

-- 8. Updated Views with Explicit Claim Lifecycle
create or replace view finance.v_public_prediction_wagers as
select
  w.id as wager_id,
  w.battle_id,
  b.title as battle_title,
  w.asset,
  w.target_side,
  w.amount,
  w.locked_odds,
  w.quadratic_influence,
  finance.public_user_alias(w.user_id) as contributor_alias,
  w.status,
  w.payout_amount,
  w.created_at,
  w.settled_at,
  w.claim_status,
  w.claim_signature
from finance.prediction_wagers w
join finance.battles b on b.id = w.battle_id;

revoke all on finance.v_public_prediction_wagers from public;
grant select on finance.v_public_prediction_wagers to authenticated, anon, service_role;

create or replace view finance.v_user_prediction_wagers as
select
  w.id as wager_id,
  w.battle_id,
  b.title as battle_title,
  b.state as battle_state,
  w.user_id,
  w.asset,
  w.target_side,
  w.amount,
  w.locked_odds,
  w.quadratic_influence,
  w.status,
  w.payout_amount,
  w.created_at,
  w.settled_at,
  w.claim_status,
  w.claim_withdrawal_id,
  w.claim_signature,
  w.claim_destination,
  w.claimed_at,
  w.idempotency_key
from finance.prediction_wagers w
join finance.battles b on b.id = w.battle_id;

revoke all on finance.v_user_prediction_wagers from public, anon;
grant select on finance.v_user_prediction_wagers to authenticated, service_role;
