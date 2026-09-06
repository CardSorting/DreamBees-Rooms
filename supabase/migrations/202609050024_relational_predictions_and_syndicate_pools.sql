-- Migration 024: Relational Prediction Markets, Parimutuel Syndicate Escrow, Dynamic Odds, Quadratic Influence, and Player Career Statistics
-- Integrates audience predictions into the double-entry accounting engine with anti-spoofing RPCs.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Extend finance.accounts to permit 'prediction' purpose
do $$
declare
  r record;
begin
  for r in (
    select conname from pg_constraint
    where conrelid = 'finance.accounts'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%purpose%in%'
  ) loop
    execute format('alter table finance.accounts drop constraint %I', r.conname);
  end loop;
end $$;

alter table finance.accounts add constraint accounts_purpose_check
  check (purpose in ('user', 'pool', 'bonus', 'fees', 'clearing', 'withdrawal', 'prediction'));

-- 2. Strongly Typed Relational Prediction Markets Table
create table finance.prediction_markets (
  battle_id uuid primary key references finance.battles(id),
  asset text not null default 'CREDITS' references finance.assets(code),
  account_id uuid not null references finance.accounts(id),
  status text not null default 'open' check (status in ('open', 'locked', 'settled', 'cancelled')),
  total_staked bigint not null default 0 check (total_staked >= 0),
  staked_a bigint not null default 0 check (staked_a >= 0),
  staked_b bigint not null default 0 check (staked_b >= 0),
  winning_side text check (winning_side in ('A', 'B', 'TIE')),
  created_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz
);

create trigger guard_prediction_markets before delete on finance.prediction_markets
  for each row execute function finance.guard_immutable_evidence();

alter table finance.prediction_markets enable row level security;
revoke all on finance.prediction_markets from public, anon;
grant select on finance.prediction_markets to authenticated, anon, service_role;
create policy prediction_markets_select on finance.prediction_markets for select
  to authenticated, anon, service_role using (true);

-- 3. Strongly Typed Relational Prediction Wagers Table
create table finance.prediction_wagers (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null references finance.battles(id),
  user_id uuid not null references auth.users(id),
  asset text not null default 'CREDITS' references finance.assets(code),
  target_side text not null check (target_side in ('A', 'B')),
  amount bigint not null check (amount > 0),
  locked_odds numeric(6, 2) not null check (locked_odds >= 1.0),
  quadratic_influence integer not null check (quadratic_influence >= 0),
  wager_transfer_id uuid not null references finance.transfers(id),
  payout_transfer_id uuid references finance.transfers(id),
  status text not null default 'active' check (status in ('active', 'won', 'lost', 'refunded', 'cancelled')),
  payout_amount bigint not null default 0 check (payout_amount >= 0),
  created_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz
);

create trigger guard_prediction_wagers before delete on finance.prediction_wagers
  for each row execute function finance.guard_immutable_evidence();

alter table finance.prediction_wagers enable row level security;
revoke all on finance.prediction_wagers from public, anon;
grant select on finance.prediction_wagers to authenticated, service_role;
create policy prediction_wagers_select on finance.prediction_wagers for select
  to authenticated, service_role using (user_id = auth.uid() or current_user = 'service_role');

-- 4. Authoritative Parimutuel Odds & Quadratic Influence Engines in SQL
create or replace function finance.calculate_parimutuel_odds(
  p_total bigint,
  p_side_pool bigint
) returns numeric(6, 2)
language sql immutable set search_path = '' as $$
  select greatest(1.15, least(6.00, round(((greatest(0, p_total)::numeric / greatest(100, greatest(0, p_side_pool))::numeric) * 0.95), 2)));
$$;

create or replace function finance.calculate_quadratic_influence(
  p_amount bigint
) returns integer
language sql immutable set search_path = '' as $$
  select least(75, round(3.0 * sqrt(greatest(0, p_amount)::numeric))::integer);
$$;

-- 5. Prediction Receipt Validation Function
create or replace function finance.prediction_wager_receipt_valid(w finance.prediction_wagers) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from finance.prediction_markets m
    join finance.accounts u on u.asset = w.asset and u.purpose = 'user' and u.owner_id = w.user_id
    join finance.accounts p on p.id = m.account_id
    where m.battle_id = w.battle_id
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

-- Extend finance.receipt_mismatches view to audit prediction wagers
create or replace view finance.receipt_mismatches as
  select 'entry'::text as kind, e.id::text as receipt_id, e.battle_id from finance.entries e where not finance.entry_receipt_valid(e)
  union all select 'bonus_funding', f.transfer_id::text, f.battle_id from finance.bonus_funding f where not finance.bonus_receipt_valid(f)
  union all select 'deposit', d.signature, null::uuid from finance.solana_deposits d where not finance.deposit_receipt_valid(d)
  union all select 'withdrawal', w.id::text, null::uuid from finance.withdrawals w where not finance.withdrawal_receipt_valid(w)
  union all select 'battle_allocation', b.id::text, b.id from finance.battles b where not finance.battle_allocation_valid(b.id)
  union all select 'prediction_wager', w.id::text, w.battle_id from finance.prediction_wagers w where not finance.prediction_wager_receipt_valid(w);

-- Extend finance.validate_receipt trigger
create or replace function finance.validate_receipt() returns trigger language plpgsql set search_path = '' as $$
begin
  case tg_table_name
    when 'entries' then
      if not finance.entry_receipt_valid(new::finance.entries) then raise exception 'entry_receipt_mismatch'; end if;
    when 'bonus_funding' then
      if not finance.bonus_receipt_valid(new::finance.bonus_funding) then raise exception 'bonus_receipt_mismatch'; end if;
    when 'solana_deposits' then
      if not finance.deposit_receipt_valid(new::finance.solana_deposits) then raise exception 'deposit_receipt_mismatch'; end if;
    when 'withdrawals' then
      if not finance.withdrawal_receipt_valid(new::finance.withdrawals) then raise exception 'withdrawal_receipt_mismatch'; end if;
    when 'prediction_wagers' then
      if not finance.prediction_wager_receipt_valid(new::finance.prediction_wagers) then raise exception 'prediction_wager_receipt_mismatch'; end if;
    else raise exception 'unsupported_receipt';
  end case;
  return new;
end $$;

create trigger validate_prediction_wager_receipt after insert or update on finance.prediction_wagers
  for each row execute function finance.validate_receipt();

-- 6. Escrow Invariant Checker: assert_prediction_funding
create or replace function finance.assert_prediction_funding(p_battle uuid) returns void
language plpgsql set search_path = '' as $$
declare
  m finance.prediction_markets;
  v_bal bigint;
  v_active_sum bigint;
begin
  select * into m from finance.prediction_markets where battle_id = p_battle for update;
  if not found then return; end if;

  select balance into v_bal from finance.accounts where id = m.account_id;
  select coalesce(sum(amount), 0) into v_active_sum from finance.prediction_wagers where battle_id = p_battle and status = 'active';

  if m.status in ('open', 'locked') then
    if v_bal <> m.total_staked or v_bal <> v_active_sum then
      raise exception 'prediction_funding_mismatch';
    end if;
  elsif m.status in ('settled', 'cancelled') then
    if v_bal <> 0 then
      raise exception 'prediction_escrow_not_cleared';
    end if;
  end if;
end $$;

-- Extend finance.assert_battle_funding to inspect prediction markets
create or replace function finance.assert_battle_funding(p_battle uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform a.id from finance.accounts a where a.id in (
    select pool_account from finance.battle_pools where battle_id = p_battle
    union all select bonus_account from finance.battle_pools where battle_id = p_battle
    union all select account_id from finance.prediction_markets where battle_id = p_battle
  ) order by a.id for update;

  if exists (select 1 from finance.pool_reconciliation where battle_id = p_battle
      and (entry_balance <> expected_entry or bonus_balance <> expected_bonus))
    or exists (select 1 from finance.receipt_mismatches where battle_id = p_battle)
  then
    raise exception 'pool_reconciliation_failed';
  end if;

  perform finance.assert_prediction_funding(p_battle);
end $$;

-- 7. Stored Procedure: open_prediction_market
create or replace function finance.open_prediction_market(
  p_battle uuid,
  p_asset text default 'CREDITS'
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

  v_account_id := finance.account(p_asset, 'prediction', p_battle::text);

  insert into finance.prediction_markets (battle_id, asset, account_id, status)
  values (p_battle, p_asset, v_account_id, 'open')
  on conflict (battle_id) do update set status = 'open' where finance.prediction_markets.status <> 'settled';

  return v_account_id;
end $$;

-- 8. Anti-Spoofing Stored Procedure: place_prediction_wager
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

  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_wager_amount';
  end if;

  select * into v_market from finance.prediction_markets where battle_id = p_battle for update;
  if not found then
    -- Automatically bootstrap prediction market if not already initialized
    perform finance.open_prediction_market(p_battle, p_asset);
    select * into strict v_market from finance.prediction_markets where battle_id = p_battle for update;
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
  where battle_id = p_battle;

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

-- 9. Stored Procedure: settle_prediction_market
create or replace function finance.settle_prediction_market(
  p_battle uuid,
  p_winning_side text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_market finance.prediction_markets;
  w record;
  v_payout bigint;
  v_user_account uuid;
  v_payout_transfer uuid;
  v_settled_count integer := 0;
  v_rem bigint;
  v_fee_acc uuid;
  v_bal bigint;
begin
  if p_winning_side not in ('A', 'B', 'TIE') then
    raise exception 'invalid_winning_side';
  end if;

  select * into v_market from finance.prediction_markets where battle_id = p_battle for update;
  if not found or v_market.status = 'settled' then
    return 0;
  end if;

  select balance into v_bal from finance.accounts where id = v_market.account_id;

  for w in select * from finance.prediction_wagers where battle_id = p_battle and status = 'active' order by created_at loop
    if w.target_side = p_winning_side then
      v_payout := least(v_bal, floor(w.amount * w.locked_odds)::bigint);
      v_bal := v_bal - v_payout;
      v_user_account := finance.account(w.asset, 'user', w.user_id::text, w.user_id);
      v_payout_transfer := finance.post(
        'pred_payout:' || p_battle || ':' || w.id,
        v_market.account_id,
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
    else
      update finance.prediction_wagers
      set status = 'lost',
          payout_amount = 0,
          settled_at = clock_timestamp()
      where id = w.id;
    end if;
    v_settled_count := v_settled_count + 1;
  end loop;

  -- Sweep platform rake / remaining pool fractions to fee account
  select balance into v_rem from finance.accounts where id = v_market.account_id;
  if v_rem > 0 then
    v_fee_acc := finance.account(v_market.asset, 'fees', 'platform');
    perform finance.post('pred_rake:' || p_battle, v_market.account_id, v_fee_acc, v_rem, 'prediction_rake');
  end if;

  update finance.prediction_markets
  set status = 'settled',
      winning_side = p_winning_side,
      settled_at = clock_timestamp()
  where battle_id = p_battle;

  perform finance.assert_prediction_funding(p_battle);
  return v_settled_count;
end $$;

-- 10. Stored Procedure: refund_prediction_market
create or replace function finance.refund_prediction_market(
  p_battle uuid
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_market finance.prediction_markets;
  w record;
  v_user_account uuid;
  v_refund_transfer uuid;
  v_refunded_count integer := 0;
begin
  select * into v_market from finance.prediction_markets where battle_id = p_battle for update;
  if not found or v_market.status in ('settled', 'cancelled') then
    return 0;
  end if;

  for w in select * from finance.prediction_wagers where battle_id = p_battle and status = 'active' order by created_at loop
    v_user_account := finance.account(w.asset, 'user', w.user_id::text, w.user_id);
    v_refund_transfer := finance.post(
      'pred_refund:' || p_battle || ':' || w.id,
      v_market.account_id,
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
  where battle_id = p_battle;

  perform finance.assert_prediction_funding(p_battle);
  return v_refunded_count;
end $$;

-- 11. Relational Battle Settle Integration
create or replace function finance.settle_battle(p_battle uuid, p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_prev_ranked uuid[];
  v_evidence finance.match_evidence;
  v_count integer;
  v record;
  v_winner_side text;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;

  select ranked_users into v_prev_ranked from finance.settlements where battle_id = p_battle;
  if found then
    if v_prev_ranked is distinct from p_ranked_users or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1 then
      raise exception 'settlement_conflict';
    end if;
    perform finance.assert_battle_funding(p_battle);
    return;
  end if;

  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  select * into v_evidence from finance.match_evidence where battle_id = p_battle;
  if found then
    if v_evidence.ranked_users is distinct from p_ranked_users then
      raise exception 'settlement_evidence_mismatch';
    end if;
  end if;

  v_count := coalesce(cardinality(p_ranked_users), 0);
  if v_count = 0 or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
    or v_count <> (select count(*) from finance.entries where battle_id = p_battle)
    or v_count <> (select count(distinct u) from unnest(p_ranked_users) u)
    or exists (select 1 from unnest(p_ranked_users) u where not exists (select 1 from finance.entries where battle_id = p_battle and user_id = u))
  then
    raise exception 'invalid_results';
  end if;

  perform finance.assert_battle_funding(p_battle);
  insert into finance.results select p_battle, u, ord from unnest(p_ranked_users) with ordinality t(u, ord);
  for v in select * from finance.pool_allocation(p_battle) where fee_amount > 0 order by asset loop
    perform finance.account(v.asset, 'fees', 'platform');
  end loop;
  for v in select * from finance.expected_pool_transfers(p_battle, 'settled') order by asset, operation_key loop
    perform finance.post(v.operation_key, v.debit_account, v.credit_account, v.amount::bigint, v.kind);
  end loop;
  insert into finance.awards select p_battle, user_id, asset, base_amount::bigint, bonus_amount::bigint
    from finance.entry_allocation(p_battle) where prize_eligible;

  insert into finance.settlements (battle_id, ranked_users, created_at)
  values (p_battle, p_ranked_users, clock_timestamp());

  -- Automatically resolve any associated prediction market
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
    select target_side into v_winner_side
    from finance.match_actions
    where battle_id = p_battle and user_id = p_ranked_users[1] and target_side is not null
    order by created_at limit 1;

    if v_winner_side is null then
      select case when e.ord = 1 then 'A' else 'B' end into v_winner_side
      from (
        select user_id, row_number() over (order by created_at asc) as ord
        from finance.entries
        where battle_id = p_battle
      ) e
      where e.user_id = p_ranked_users[1];
    end if;

    perform finance.settle_prediction_market(p_battle, coalesce(v_winner_side, 'A'));
  end if;

  update finance.battles set state = 'settled' where id = p_battle;
end $$;

-- Relational Battle Cancel Integration
create or replace function finance.cancel_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v record;
begin
  select state into strict v_state from finance.battles where id = p_battle for update;
  if v_state = 'settled' then raise exception 'already_settled'; end if;
  perform finance.assert_battle_funding(p_battle);
  if v_state = 'cancelled' then return; end if;
  for v in select * from finance.expected_pool_transfers(p_battle, 'cancelled') order by asset, operation_key loop
    perform finance.post(v.operation_key, v.debit_account, v.credit_account, v.amount::bigint, v.kind);
  end loop;

  -- Automatically refund any associated prediction market
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
    perform finance.refund_prediction_market(p_battle);
  end if;

  update finance.battles set state = 'cancelled' where id = p_battle;
  perform finance.assert_battle_funding(p_battle);
end $$;

-- 12. Relational Views: v_battle_prediction_markets & v_user_prediction_wagers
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
  (select count(*)::integer from finance.prediction_wagers w where w.battle_id = m.battle_id) as wagers_count,
  finance.calculate_parimutuel_odds(m.total_staked, m.staked_a) as odds_a,
  finance.calculate_parimutuel_odds(m.total_staked, m.staked_b) as odds_b,
  m.winning_side,
  m.created_at,
  m.settled_at
from finance.prediction_markets m
join finance.battles b on b.id = m.battle_id;

create or replace function finance.get_battle_prediction_market(p_battle uuid)
returns table (
  battle_id uuid,
  battle_title text,
  battle_state text,
  market_status text,
  asset text,
  total_staked bigint,
  staked_a bigint,
  staked_b bigint,
  wagers_count integer,
  odds_a numeric(6, 2),
  odds_b numeric(6, 2),
  winning_side text,
  created_at timestamptz,
  settled_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    battle_id,
    battle_title,
    battle_state,
    market_status,
    asset,
    total_staked,
    staked_a,
    staked_b,
    wagers_count,
    odds_a,
    odds_b,
    winning_side,
    created_at,
    settled_at
  from finance.v_battle_prediction_markets
  where battle_id = p_battle;
$$;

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
  w.settled_at
from finance.prediction_wagers w
join finance.battles b on b.id = w.battle_id;

create or replace function finance.get_user_predictions_relational(
  p_user uuid,
  p_limit integer default 50
)
returns table (
  wager_id uuid,
  battle_id uuid,
  battle_title text,
  battle_state text,
  target_side text,
  amount bigint,
  locked_odds numeric(6, 2),
  quadratic_influence integer,
  status text,
  payout_amount bigint,
  created_at timestamptz,
  settled_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_caller uuid := auth.uid();
begin
  if current_user <> 'service_role' and (v_caller is null or v_caller <> p_user) then
    raise exception 'unauthorized';
  end if;

  return query
  select
    v.wager_id,
    v.battle_id,
    v.battle_title,
    v.battle_state,
    v.target_side,
    v.amount,
    v.locked_odds,
    v.quadratic_influence,
    v.status,
    v.payout_amount,
    v.created_at,
    v.settled_at
  from finance.v_user_prediction_wagers v
  where v.user_id = p_user
  order by v.created_at desc
  limit greatest(1, least(100, coalesce(p_limit, 50)));
end $$;

create or replace function finance.my_predictions(p_battle uuid default null)
returns table (
  wager_id uuid,
  battle_id uuid,
  battle_title text,
  battle_state text,
  target_side text,
  amount bigint,
  locked_odds numeric(6, 2),
  quadratic_influence integer,
  status text,
  payout_amount bigint,
  created_at timestamptz,
  settled_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;

  return query
  select
    v.wager_id,
    v.battle_id,
    v.battle_title,
    v.battle_state,
    v.target_side,
    v.amount,
    v.locked_odds,
    v.quadratic_influence,
    v.status,
    v.payout_amount,
    v.created_at,
    v.settled_at
  from finance.v_user_prediction_wagers v
  where v.user_id = v_user
    and (p_battle is null or v.battle_id = p_battle)
  order by v.created_at desc;
end $$;

-- 13. Relational Player Career Stats & ELO Rating Views
create or replace view finance.v_user_career_stats as
with entrant_summary as (
  select
    e.user_id,
    count(distinct e.battle_id)::integer as matches_played,
    count(distinct case when r.rank = 1 then e.battle_id end)::integer as matches_won,
    coalesce(sum(a.base_amount + a.bonus_amount), 0)::bigint as total_credits_won,
    coalesce(max(a.base_amount + a.bonus_amount), 0)::bigint as highest_payout
  from finance.entries e
  left join finance.results r on r.battle_id = e.battle_id and r.user_id = e.user_id
  left join finance.awards a on a.battle_id = e.battle_id and a.user_id = e.user_id
  group by e.user_id
),
streaks as (
  select
    e.user_id,
    e.battle_id,
    r.rank,
    b.created_at,
    row_number() over (partition by e.user_id order by b.created_at desc) as rn
  from finance.entries e
  join finance.battles b on b.id = e.battle_id
  left join finance.results r on r.battle_id = e.battle_id and r.user_id = e.user_id
  where b.state = 'settled'
),
current_streaks as (
  select
    user_id,
    count(*)::integer as current_streak
  from streaks
  where rank = 1
  group by user_id
)
select
  u.id as user_id,
  coalesce(s.matches_played, 0)::integer as matches_played,
  coalesce(s.matches_won, 0)::integer as matches_won,
  case when coalesce(s.matches_played, 0) > 0
       then round((coalesce(s.matches_won, 0)::numeric / s.matches_played::numeric) * 100.0, 1)
       else 0.0 end as win_rate,
  coalesce(s.total_credits_won, 0)::bigint as total_credits_won,
  coalesce(s.highest_payout, 0)::bigint as highest_payout,
  coalesce(c.current_streak, 0)::integer as current_streak,
  -- Deterministic ELO rating: base 1200 + 25 * wins - 15 * losses + 10 * streak
  (1200 + (25 * coalesce(s.matches_won, 0)) - (15 * (coalesce(s.matches_played, 0) - coalesce(s.matches_won, 0))) + (10 * coalesce(c.current_streak, 0)))::integer as elo_rating
from auth.users u
left join entrant_summary s on s.user_id = u.id
left join current_streaks c on c.user_id = u.id;

create or replace function finance.get_user_career_stats(p_user uuid)
returns table (
  user_id uuid,
  matches_played integer,
  matches_won integer,
  win_rate numeric,
  total_credits_won bigint,
  highest_payout bigint,
  current_streak integer,
  elo_rating integer
)
language sql stable security definer set search_path = '' as $$
  select
    user_id,
    matches_played,
    matches_won,
    win_rate,
    total_credits_won,
    highest_payout,
    current_streak,
    elo_rating
  from finance.v_user_career_stats
  where user_id = p_user;
$$;

create or replace function finance.my_career_stats()
returns table (
  user_id uuid,
  matches_played integer,
  matches_won integer,
  win_rate numeric,
  total_credits_won bigint,
  highest_payout bigint,
  current_streak integer,
  elo_rating integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;

  return query
  select * from finance.get_user_career_stats(v_user);
end $$;

-- 14. Explicit Role Privileges & Isolation
grant select on finance.v_battle_prediction_markets to authenticated, anon, service_role;
grant select on finance.v_user_prediction_wagers to authenticated, service_role;
grant select on finance.v_user_career_stats to authenticated, anon, service_role;

grant execute on function finance.calculate_parimutuel_odds(bigint, bigint) to authenticated, anon, service_role;
grant execute on function finance.calculate_quadratic_influence(bigint) to authenticated, anon, service_role;
grant execute on function finance.get_battle_prediction_market(uuid) to authenticated, anon, service_role;
grant execute on function finance.get_user_career_stats(uuid) to authenticated, anon, service_role;

grant execute on function finance.place_prediction_wager(uuid, text, bigint, text) to authenticated, service_role;
grant execute on function finance.my_predictions(uuid) to authenticated;
grant execute on function finance.my_career_stats() to authenticated;
grant execute on function finance.get_user_predictions_relational(uuid, integer) to authenticated, service_role;

grant execute on function finance.open_prediction_market(uuid, text) to service_role;
grant execute on function finance.settle_prediction_market(uuid, text) to service_role;
grant execute on function finance.refund_prediction_market(uuid) to service_role;
grant execute on function finance.assert_prediction_funding(uuid) to service_role;

commit;
