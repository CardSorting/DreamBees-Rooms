-- Migration 025: Pro-Rata Parimutuel Distribution, Multi-Asset Solana Wagers, Pseudonymous Identity Masking & Solvency Verification
-- Eliminates greedy sequential payout risk with proportional parimutuel distribution.
-- Extends prediction markets to support multi-asset pools (SOL, SOL_DEVNET, CREDITS).
-- Masks user internal UUIDs across public views with canonical pseudonyms.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Support Multi-Asset Prediction Markets
do $$
declare
  r record;
begin
  for r in (
    select conname from pg_constraint
    where conrelid = 'finance.prediction_markets'::regclass and contype = 'p'
  ) loop
    execute format('alter table finance.prediction_markets drop constraint %I', r.conname);
  end loop;
end $$;

alter table finance.prediction_markets add primary key (battle_id, asset);

alter table finance.prediction_markets
  add column if not exists fee_bps integer not null default 250 check (fee_bps between 0 and 1000),
  add column if not exists total_payout bigint not null default 0 check (total_payout >= 0),
  add column if not exists total_fee bigint not null default 0 check (total_fee >= 0);

-- 2. Pseudonymous Public User Identifier Function (Privacy Hardening)
create or replace function finance.public_user_alias(p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_wallet text;
begin
  if p_user is null then return 'Anonymous'; end if;

  select provider_id into v_wallet
  from auth.identities
  where user_id = p_user and provider in ('solana', 'web3')
  limit 1;

  if v_wallet is not null and length(v_wallet) >= 8 then
    return substr(v_wallet, 1, 4) || '...' || substr(v_wallet, length(v_wallet) - 3, 4);
  end if;

  return 'Player #' || substr(p_user::text, 1, 6);
end $$;

grant execute on function finance.public_user_alias(uuid) to authenticated, anon, service_role;

-- 3. Masked Public Wagers View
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
  w.settled_at
from finance.prediction_wagers w
join finance.battles b on b.id = w.battle_id;

revoke all on finance.v_public_prediction_wagers from public;
grant select on finance.v_public_prediction_wagers to authenticated, anon, service_role;

-- 4. Multi-Asset open_prediction_market
drop function if exists finance.open_prediction_market(uuid, text);

create or replace function finance.open_prediction_market(
  p_battle uuid,
  p_asset text default 'CREDITS',
  p_fee_bps integer default 250
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_account_id uuid;
begin
  select state into strict v_state from finance.battles where id = p_battle;
  if v_state in ('settled', 'cancelled') then
    raise exception 'battle_already_concluded';
  end if;

  if p_asset not in ('CREDITS', 'SOL_DEVNET', 'SOL') then
    raise exception 'invalid_asset';
  end if;

  v_account_id := finance.account(p_asset, 'prediction', p_battle::text || ':' || p_asset);

  insert into finance.prediction_markets (battle_id, asset, account_id, status, fee_bps)
  values (p_battle, p_asset, v_account_id, 'open', coalesce(p_fee_bps, 250))
  on conflict (battle_id, asset) do update
    set status = 'open', fee_bps = coalesce(p_fee_bps, finance.prediction_markets.fee_bps)
    where finance.prediction_markets.status <> 'settled';

  return v_account_id;
end $$;

-- 5. Hardened place_prediction_wager
create or replace function finance.place_prediction_wager(
  p_battle uuid,
  p_side text,
  p_amount bigint,
  p_asset text default 'CREDITS'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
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

  if p_side not in ('A', 'B') then
    raise exception 'invalid_prediction_side';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 9007199254740991 then
    raise exception 'invalid_wager_amount';
  end if;

  if p_asset not in ('CREDITS', 'SOL_DEVNET', 'SOL') then
    raise exception 'invalid_asset';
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
    locked_odds, quadratic_influence, wager_transfer_id, status
  ) values (
    v_wager_id, p_battle, v_user, p_asset, p_side, p_amount,
    v_odds, v_influence, v_transfer_id, 'active'
  );

  update finance.prediction_markets
  set total_staked = total_staked + p_amount,
      staked_a = staked_a + (case when p_side = 'A' then p_amount else 0 end),
      staked_b = staked_b + (case when p_side = 'B' then p_amount else 0 end)
  where battle_id = p_battle and asset = p_asset;

  -- Record spectator crowd action to feed into real-time momentum evaluator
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

-- 6. Mathematical Pro-Rata Parimutuel Settlement Engine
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
begin
  if p_winning_side not in ('A', 'B', 'TIE') then
    raise exception 'invalid_winning_side';
  end if;

  for m in select * from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked') for update loop
    if p_winning_side = 'TIE' then
      -- TIE outcome: 100% refund of all active wagers
      perform finance.refund_prediction_market(p_battle);
      return 0;
    end if;

    select coalesce(sum(amount), 0) into v_win_staked
    from finance.prediction_wagers
    where battle_id = p_battle and asset = m.asset and target_side = p_winning_side and status = 'active';

    select coalesce(sum(amount), 0) into v_active_staked
    from finance.prediction_wagers
    where battle_id = p_battle and asset = m.asset and status = 'active';

    -- Edge case: zero winners exist across this market. Refund all stakes to prevent unfair confiscation.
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

      continue;
    end if;

    -- Standard Parimutuel Rake Calculation with Capital Preservation Bound
    v_fee := floor(v_active_staked * m.fee_bps / 10000)::bigint;
    if v_active_staked - v_fee < v_win_staked then
      v_fee := greatest(0, v_active_staked - v_win_staked);
    end if;
    v_distributable := v_active_staked - v_fee;

    v_total_paid := 0;

    -- 1. Pro-Rata Distribution to Winners
    for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and target_side = p_winning_side and status = 'active' order by id loop
      v_payout := floor((w.amount::numeric * v_distributable::numeric) / v_win_staked::numeric)::bigint;
      v_total_paid := v_total_paid + v_payout;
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
        total_fee = v_rem,
        settled_at = clock_timestamp()
    where battle_id = p_battle and asset = m.asset;
  end loop;

  perform finance.assert_prediction_funding(p_battle);
  return v_settled_count;
end $$;

-- 7. Multi-Asset refund_prediction_market
create or replace function finance.refund_prediction_market(
  p_battle uuid
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m finance.prediction_markets;
  w record;
  v_user_account uuid;
  v_refund_transfer uuid;
  v_refunded_count integer := 0;
begin
  for m in select * from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked') for update loop
    for w in select * from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and status = 'active' order by id loop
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

-- 8. Updated assert_prediction_funding (Strict Invariant Check)
create or replace function finance.assert_prediction_funding(p_battle uuid) returns void
language plpgsql set search_path = '' as $$
declare
  m finance.prediction_markets;
  v_bal bigint;
  v_active_sum bigint;
begin
  for m in select * from finance.prediction_markets where battle_id = p_battle for update loop
    select balance into v_bal from finance.accounts where id = m.account_id;
    select coalesce(sum(amount), 0) into v_active_sum
    from finance.prediction_wagers where battle_id = p_battle and asset = m.asset and status = 'active';

    if m.status in ('open', 'locked') then
      if v_bal <> m.total_staked or v_bal <> v_active_sum then
        raise exception 'prediction_funding_mismatch';
      end if;
    elsif m.status in ('settled', 'cancelled') then
      if v_bal <> 0 then
        raise exception 'prediction_escrow_not_cleared';
      end if;
    end if;
  end loop;
end $$;

-- 9. Role Privileges
revoke all on function finance.open_prediction_market(uuid, text, integer) from public, anon;
grant execute on function finance.open_prediction_market(uuid, text, integer) to authenticated, service_role;

revoke all on function finance.place_prediction_wager(uuid, text, bigint, text) from public, anon;
grant execute on function finance.place_prediction_wager(uuid, text, bigint, text) to authenticated, service_role;

revoke all on function finance.settle_prediction_market(uuid, text) from public, anon, authenticated;
grant execute on function finance.settle_prediction_market(uuid, text) to service_role;

revoke all on function finance.refund_prediction_market(uuid) from public, anon, authenticated;
grant execute on function finance.refund_prediction_market(uuid) to service_role;

commit;
