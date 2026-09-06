-- ============================================================================
-- Migration 029: Hardened Parimutuel Wagers, Solana Settlement Waterfall,
-- Zero-Deficit Pool Verification, and Cryptographic User Identifiers
-- ============================================================================

-- 1. Extend prediction_wagers with verified Solana identity, immutable pseudonym, and deposit linkage
alter table finance.prediction_wagers
  add column if not exists solana_address text
    check (solana_address is null or finance.solana_base58(solana_address, 32));

alter table finance.prediction_wagers
  add column if not exists user_alias text not null default 'Anonymous';

alter table finance.prediction_wagers
  add column if not exists deposit_signature text
    check (deposit_signature is null or finance.solana_base58(deposit_signature, 64));

create index if not exists idx_prediction_wagers_solana_addr
  on finance.prediction_wagers(battle_id, solana_address)
  where solana_address is not null;

create index if not exists idx_prediction_wagers_deposit_sig
  on finance.prediction_wagers(deposit_signature)
  where deposit_signature is not null;

-- Backfill user_alias and solana_address for existing wagers
update finance.prediction_wagers
set user_alias = coalesce(finance.public_user_alias(user_id), 'Anonymous')
where user_alias is null or user_alias = 'Anonymous';

-- 2. Helper: Resolve user's primary verified Solana address from auth.identities
create or replace function finance.get_user_solana_address(p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_raw text;
  v_wallet text;
begin
  if p_user is null then return null; end if;

  select provider_id into v_raw
  from auth.identities
  where user_id = p_user and provider in ('web3', 'solana')
  limit 1;

  if v_raw is null then return null; end if;

  v_wallet := replace(replace(v_raw, 'web3:solana:', ''), 'solana:', '');
  if length(v_wallet) >= 32 and finance.solana_base58(v_wallet, 32) then
    return v_wallet;
  end if;

  return null;
end $$;

grant execute on function finance.get_user_solana_address(uuid) to authenticated, service_role;

-- 3. Hardened require_solana_identity accepting both web3 and solana provider formats
create or replace function finance.require_solana_identity(p_user uuid, p_address text) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from auth.identities
  where user_id = p_user
    and (
      (provider = 'web3' and provider_id = 'web3:solana:' || p_address)
      or (provider = 'solana' and (provider_id = 'solana:' || p_address or provider_id = p_address))
    )
  for share;
  if not found then raise exception 'unverified_wallet'; end if;
end $$;

-- 4. Hardened place_prediction_wager with Identity Verification and Slip Binding
create or replace function finance.place_prediction_wager(
  p_battle uuid,
  p_side text,
  p_amount bigint,
  p_asset text default 'CREDITS',
  p_idempotency_key text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_existing_id uuid;
  v_market finance.prediction_markets;
  v_user_account uuid;
  v_wager_id uuid;
  v_transfer_id uuid;
  v_total bigint;
  v_side_pool bigint;
  v_odds numeric(6, 2);
  v_influence integer;
  v_seq integer;
  v_op_key text;
  v_solana_addr text := null;
  v_user_alias text;
  v_deposit_sig text := null;
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;

  -- 1. Idempotency Check: return existing wager if previously submitted
  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select id into v_existing_id from finance.prediction_wagers
    where user_id = v_user and battle_id = p_battle and idempotency_key = p_idempotency_key;
    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_side not in ('A', 'B') then
    raise exception 'invalid_prediction_side';
  end if;

  if p_asset not in ('CREDITS', 'SOL_DEVNET', 'SOL') then
    raise exception 'invalid_asset';
  end if;

  -- Strict Bounds & Cryptographic Identity Verification
  if p_asset = 'CREDITS' then
    if p_amount is null or p_amount < 10 or p_amount > 1000000 then
      raise exception 'invalid_wager_amount';
    end if;
    v_solana_addr := finance.get_user_solana_address(v_user);
    v_user_alias := finance.public_user_alias(v_user);
  elsif p_asset in ('SOL_DEVNET', 'SOL') then
    -- Min 10,000,000 lamports (0.01 SOL), Max 100,000,000,000 lamports (100 SOL)
    if p_amount is null or p_amount < 10000000 or p_amount > 100000000000 then
      raise exception 'invalid_wager_amount';
    end if;

    -- Strict Web3 Solana Identity Verification
    v_solana_addr := finance.get_user_solana_address(v_user);
    if v_solana_addr is null then
      raise exception 'unverified_wallet';
    end if;
    perform finance.require_solana_identity(v_user, v_solana_addr);
    v_user_alias := finance.public_user_alias(v_user);

    -- Link to latest on-chain deposit for cryptographic provenance
    select signature into v_deposit_sig
    from finance.solana_deposits
    where user_id = v_user and asset = p_asset
    order by slot desc, created_at desc
    limit 1;
  end if;

  select * into v_market from finance.prediction_markets
  where battle_id = p_battle and asset = p_asset for update;

  if not found then
    perform finance.open_prediction_market(p_battle, p_asset);
    select * into strict v_market from finance.prediction_markets
    where battle_id = p_battle and asset = p_asset for update;
  end if;

  if v_market.status <> 'open' then
    raise exception 'prediction_market_not_open';
  end if;

  if not exists (select 1 from finance.battles where id = p_battle and state in ('open', 'locked')) then
    raise exception 'battle_not_active';
  end if;

  v_user_account := finance.account(p_asset, 'user', v_user::text, v_user);

  v_total := v_market.total_staked + p_amount;
  v_side_pool := (case when p_side = 'A' then v_market.staked_a else v_market.staked_b end) + p_amount;
  v_odds := finance.calculate_parimutuel_odds(v_total, v_side_pool);
  v_influence := finance.calculate_quadratic_influence(p_amount);

  v_wager_id := gen_random_uuid();
  v_op_key := 'pred_wager:' || p_battle || ':' || v_wager_id;

  -- Atomic ledger transfer: user -> prediction escrow
  v_transfer_id := finance.post(v_op_key, v_user_account, v_market.account_id, p_amount, 'prediction_wager');

  insert into finance.prediction_wagers (
    id, battle_id, user_id, asset, target_side, amount,
    locked_odds, quadratic_influence, wager_transfer_id, status, idempotency_key,
    claim_status, solana_address, user_alias, deposit_signature
  ) values (
    v_wager_id, p_battle, v_user, p_asset, p_side, p_amount,
    v_odds, v_influence, v_transfer_id, 'active', p_idempotency_key,
    'unclaimed', v_solana_addr, v_user_alias, v_deposit_sig
  );

  update finance.prediction_markets
  set total_staked = total_staked + p_amount,
      staked_a = staked_a + (case when p_side = 'A' then p_amount else 0 end),
      staked_b = staked_b + (case when p_side = 'B' then p_amount else 0 end)
  where battle_id = p_battle and asset = p_asset;

  -- Record spectator crowd action
  select coalesce(max(sequence_num), 0) + 1 into v_seq
  from finance.match_actions where battle_id = p_battle and user_id = v_user;

  insert into finance.match_actions (
    battle_id, user_id, sequence_num, action_type, points, penalties,
    target_side, multiplier, action_metadata, client_timestamp, server_timestamp
  ) values (
    p_battle, v_user, v_seq, 'score', v_influence, 0,
    p_side, 1.0, 'spectator_prediction',
    (extract(epoch from clock_timestamp()) * 1000)::bigint,
    (extract(epoch from clock_timestamp()) * 1000)::bigint
  );

  perform finance.assert_prediction_funding(p_battle);
  return v_wager_id;
end $$;

grant execute on function finance.place_prediction_wager(uuid, text, bigint, text, text) to authenticated, service_role;

-- 5. Hardened settle_prediction_market with Direct Waterfall Distribution & Zero-Deficit Clearance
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
  v_pool_bal bigint;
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

      -- Direct waterfall hook: distribute collected rake across the 4 Phantom hot wallets
      perform finance.distribute_platform_fees(m.asset, p_battle);
    end if;

    -- 4. Mathematical Zero-Deficit Pool Verification
    select balance into v_pool_bal from finance.accounts where id = m.account_id;
    if v_pool_bal <> 0 then
      raise exception 'prediction_escrow_not_cleared';
    end if;

    update finance.prediction_markets
    set status = 'settled',
        winning_side = p_winning_side,
        total_payout = v_total_paid,
        total_fee = coalesce(v_rem, 0),
        settled_at = clock_timestamp()
    where battle_id = p_battle and asset = m.asset;

    -- 5. Record Verifiable Settlement Manifest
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

grant execute on function finance.settle_prediction_market(uuid, text) to service_role;

-- 6. Hardened claim_prediction_wager using get_user_solana_address default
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
    v_dest := finance.get_user_solana_address(v_user);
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

-- 7. Update public and user views with hardened pseudonymity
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
  w.user_alias as contributor_alias,
  w.status,
  w.payout_amount,
  w.created_at,
  w.settled_at,
  w.claim_status,
  w.claim_signature,
  case when w.solana_address is not null then
    substr(w.solana_address, 1, 4) || '...' || substr(w.solana_address, length(w.solana_address) - 3, 4)
  else null end as contributor_wallet,
  case when w.deposit_signature is not null then
    substr(w.deposit_signature, 1, 6) || '...' || substr(w.deposit_signature, length(w.deposit_signature) - 5, 6)
  else null end as deposit_signature_masked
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
  w.idempotency_key,
  w.user_alias,
  w.solana_address,
  w.deposit_signature
from finance.prediction_wagers w
join finance.battles b on b.id = w.battle_id;

revoke all on finance.v_user_prediction_wagers from public, anon;
grant select on finance.v_user_prediction_wagers to authenticated, service_role;

-- 8. Hardened battle prediction markets view with asset-isolated wager count
create or replace view finance.v_battle_prediction_markets as
select
  m.battle_id,
  b.title as battle_title,
  b.state as battle_state,
  m.status as market_status,
  m.asset,
  m.total_staked,
  m.staked_a,
  m.staked_b,
  (select count(*)::integer from finance.prediction_wagers w where w.battle_id = m.battle_id and w.asset = m.asset) as wagers_count,
  finance.calculate_parimutuel_odds(m.total_staked, m.staked_a) as odds_a,
  finance.calculate_parimutuel_odds(m.total_staked, m.staked_b) as odds_b,
  m.winning_side,
  m.created_at,
  m.settled_at
from finance.prediction_markets m
join finance.battles b on b.id = m.battle_id;

revoke all on finance.v_battle_prediction_markets from public;
grant select on finance.v_battle_prediction_markets to authenticated, anon, service_role;
