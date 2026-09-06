-- Migration 026: Verifiable Prediction Settlement Manifests, Idempotent Wagers, and Multi-Asset Receipt Hardening
-- Adds immutable finance.prediction_settlements table with deterministic SHA-256 clearing digests.
-- Fixes multi-asset receipt validation to join on (battle_id, asset).
-- Adds idempotency_key support and tick bounds on prediction wagers.
-- Strips web3:solana: prefix from public_user_alias for clean base58 address masking.
-- Integrates prediction winnings into user financial profiles.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Idempotency Key and Constraints on prediction_wagers
alter table finance.prediction_wagers
  add column if not exists idempotency_key text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'prediction_wagers_idempotency_key_uniq'
      and conrelid = 'finance.prediction_wagers'::regclass
  ) then
    alter table finance.prediction_wagers
      add constraint prediction_wagers_idempotency_key_uniq
      unique (user_id, battle_id, idempotency_key);
  end if;
end $$;

-- 2. Verifiable Prediction Settlement Manifest Table
create table if not exists finance.prediction_settlements (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null references finance.battles(id),
  asset text not null,
  winning_side text not null check (winning_side in ('A', 'B', 'TIE')),
  total_staked bigint not null check (total_staked >= 0),
  staked_winner bigint not null check (staked_winner >= 0),
  staked_loser bigint not null check (staked_loser >= 0),
  distributable_pool bigint not null check (distributable_pool >= 0),
  total_payout bigint not null check (total_payout >= 0),
  platform_rake bigint not null check (platform_rake >= 0),
  dust_amount bigint not null check (dust_amount >= 0),
  winners_count integer not null check (winners_count >= 0),
  losers_count integer not null check (losers_count >= 0),
  settlement_digest text not null unique check (length(settlement_digest) = 64),
  settled_at timestamptz not null default clock_timestamp(),
  foreign key (battle_id, asset) references finance.prediction_markets(battle_id, asset)
);

create or replace function finance.guard_prediction_settlements() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'prediction_settlements_immutable';
end $$;

drop trigger if exists guard_prediction_settlements on finance.prediction_settlements;
create trigger guard_prediction_settlements before update or delete on finance.prediction_settlements
  for each row execute function finance.guard_prediction_settlements();

alter table finance.prediction_settlements enable row level security;
revoke all on finance.prediction_settlements from public, anon;
grant select on finance.prediction_settlements to authenticated, anon, service_role;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'finance' and tablename = 'prediction_settlements' and policyname = 'prediction_settlements_select'
  ) then
    create policy prediction_settlements_select on finance.prediction_settlements for select using (true);
  end if;
end $$;

-- 3. Strict Multi-Asset Receipt Validation Fix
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
        (w.status = 'active' and w.payout_amount = 0 and w.payout_transfer_id is null)
        or
        (w.status = 'lost' and w.payout_amount = 0 and w.payout_transfer_id is null)
        or
        (w.status = 'won' and w.payout_amount > 0 and w.payout_transfer_id is not null and
         finance.transfer_matches(w.payout_transfer_id, w.asset, w.payout_amount, 'prediction_payout', 'pred_payout:' || w.battle_id || ':' || w.id, p.id, u.id))
        or
        (w.status = 'refunded' and w.payout_amount = w.amount and w.payout_transfer_id is not null and
         finance.transfer_matches(w.payout_transfer_id, w.asset, w.amount, 'prediction_refund', 'pred_refund:' || w.battle_id || ':' || w.id, p.id, u.id))
      )
  );
$$;

-- 4. Clean Pseudonymous User Alias Function (Strip web3:solana: prefix)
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
    if length(v_wallet) >= 8 then
      return substr(v_wallet, 1, 4) || '...' || substr(v_wallet, length(v_wallet) - 3, 4);
    end if;
  end if;

  return 'Player #' || substr(p_user::text, 1, 6);
end $$;

-- 5. Hardened place_prediction_wager with Idempotency & Tick Bounds
drop function if exists finance.place_prediction_wager(uuid, text, bigint, text);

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

  -- Strict Bounds: Prevent dust attacks, overflows, and negative values
  if p_asset = 'CREDITS' then
    if p_amount is null or p_amount < 10 or p_amount > 1000000 then
      raise exception 'invalid_wager_amount';
    end if;
  elsif p_asset in ('SOL_DEVNET', 'SOL') then
    -- Min 10,000,000 lamports (0.01 SOL), Max 100,000,000,000 lamports (100 SOL)
    if p_amount is null or p_amount < 10000000 or p_amount > 100000000000 then
      raise exception 'invalid_wager_amount';
    end if;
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
    locked_odds, quadratic_influence, wager_transfer_id, status, idempotency_key
  ) values (
    v_wager_id, p_battle, v_user, p_asset, p_side, p_amount,
    v_odds, v_influence, v_transfer_id, 'active', p_idempotency_key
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

-- 6. Verifiable Parimutuel Settlement Engine with Manifest Generation
create or replace function finance.settle_prediction_market(
  p_battle uuid,
  p_winning_side text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m finance.prediction_markets;
  w record;
  v_settled_count integer := 0;
  v_win_staked bigint;
  v_active_staked bigint;
  v_fee bigint;
  v_distributable bigint;
  v_payout bigint;
  v_user_account uuid;
  v_payout_transfer uuid;
  v_total_paid bigint;
  v_rem bigint;
  v_fee_acc uuid;
  v_winners_count integer;
  v_losers_count integer;
  v_digest text;
begin
  if p_winning_side not in ('A', 'B', 'TIE') then
    raise exception 'invalid_winning_side';
  end if;

  for m in select * from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked') for update loop
    if p_winning_side = 'TIE' then
      -- TIE outcome: 100% refund of all active wagers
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

    -- Edge case: zero winners exist across this market. Refund all stakes to prevent confiscation.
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
        set status = 'refunded', payout_amount = w.amount, payout_transfer_id = v_payout_transfer, settled_at = clock_timestamp()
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

    -- Standard Parimutuel Rake Calculation with Capital Preservation Bound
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
          payout_amount = v_payout,
          payout_transfer_id = v_payout_transfer,
          settled_at = clock_timestamp()
      where id = w.id;

      v_settled_count := v_settled_count + 1;
    end loop;

    -- 2. Mark Losers
    for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and target_side <> p_winning_side and status = 'active' loop
      update finance.prediction_wagers
      set status = 'lost',
          payout_amount = 0,
          settled_at = clock_timestamp()
      where id = w.id;

      v_losers_count := v_losers_count + 1;
      v_settled_count := v_settled_count + 1;
    end loop;

    -- 3. Sweep platform fee rake + rounding dust to platform fee account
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

-- 7. Integrated User Financial Profile Function
drop function if exists finance.my_financial_profile();
drop function if exists finance.get_user_financial_profile(uuid);

create or replace function finance.get_user_financial_profile(p_user uuid)
returns table (
  user_id uuid,
  available_credits bigint,
  available_sol bigint,
  total_entries_count bigint,
  total_winnings_credits bigint,
  total_winnings_sol bigint,
  total_deposits_count bigint,
  total_withdrawals_count bigint,
  total_predictions_count bigint,
  won_predictions_count bigint,
  prediction_winnings_credits bigint,
  prediction_winnings_sol bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role'
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and auth.uid() is not null
     and auth.uid() is distinct from p_user then
    raise exception 'unauthorized';
  end if;

  return query
  select
    p_user as user_id,
    coalesce((select balance from finance.accounts where owner_id = p_user and asset = 'CREDITS' and purpose = 'user'), 0)::bigint as available_credits,
    coalesce((select balance from finance.accounts where owner_id = p_user and asset in ('SOL', 'SOL_DEVNET') and purpose = 'user' limit 1), 0)::bigint as available_sol,
    (select count(*)::bigint from finance.entries e where e.user_id = p_user) as total_entries_count,
    (
      coalesce((select sum(aw.base_amount + aw.bonus_amount) from finance.awards aw where aw.user_id = p_user and aw.asset = 'CREDITS'), 0) +
      coalesce((select sum(w.payout_amount) from finance.prediction_wagers w where w.user_id = p_user and w.asset = 'CREDITS' and w.status = 'won'), 0)
    )::bigint as total_winnings_credits,
    (
      coalesce((select sum(aw.base_amount + aw.bonus_amount) from finance.awards aw where aw.user_id = p_user and aw.asset in ('SOL', 'SOL_DEVNET')), 0) +
      coalesce((select sum(w.payout_amount) from finance.prediction_wagers w where w.user_id = p_user and w.asset in ('SOL', 'SOL_DEVNET') and w.status = 'won'), 0)
    )::bigint as total_winnings_sol,
    (select count(*)::bigint from finance.solana_deposits d where d.user_id = p_user) as total_deposits_count,
    (select count(*)::bigint from finance.withdrawals w where w.user_id = p_user) as total_withdrawals_count,
    (select count(*)::bigint from finance.prediction_wagers w where w.user_id = p_user) as total_predictions_count,
    (select count(*)::bigint from finance.prediction_wagers w where w.user_id = p_user and w.status = 'won') as won_predictions_count,
    coalesce((select sum(w.payout_amount) from finance.prediction_wagers w where w.user_id = p_user and w.asset = 'CREDITS' and w.status = 'won'), 0)::bigint as prediction_winnings_credits,
    coalesce((select sum(w.payout_amount) from finance.prediction_wagers w where w.user_id = p_user and w.asset in ('SOL', 'SOL_DEVNET') and w.status = 'won'), 0)::bigint as prediction_winnings_sol;
end $$;

create or replace function finance.my_financial_profile()
returns table (
  user_id uuid,
  available_credits bigint,
  available_sol bigint,
  total_entries_count bigint,
  total_winnings_credits bigint,
  total_winnings_sol bigint,
  total_deposits_count bigint,
  total_withdrawals_count bigint,
  total_predictions_count bigint,
  won_predictions_count bigint,
  prediction_winnings_credits bigint,
  prediction_winnings_sol bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;
  return query select * from finance.get_user_financial_profile(v_user);
end $$;

grant execute on function finance.get_user_financial_profile(uuid) to authenticated, service_role;
grant execute on function finance.my_financial_profile() to authenticated;

-- 8. Revoke raw select on v_user_prediction_wagers for public safety
revoke all on finance.v_user_prediction_wagers from public, anon, authenticated;
grant select on finance.v_user_prediction_wagers to service_role;

commit;
