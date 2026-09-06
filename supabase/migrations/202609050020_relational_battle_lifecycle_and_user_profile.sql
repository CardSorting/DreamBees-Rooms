-- Migration 020: Self-Contained Finance Battle Lifecycle, Batch Match Actions, and Zero-Spoofing User Profile Procedures
-- Establishes authoritative lifecycle procedures in finance schema, batch action recording, and anti-spoofing identity-bound RPCs.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Authoritative Battle Lifecycle Procedures in schema finance
create or replace function finance.create_battle_relational(
  p_id uuid,
  p_slug text,
  p_title text,
  p_capacity integer,
  p_opens timestamptz,
  p_closes timestamptz,
  p_pools finance.battle_pool_spec[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_spec finance.battle_pool_spec;
  v_len integer;
begin
  v_len := coalesce(cardinality(p_pools), 0);
  if v_len not between 1 and 3 then raise exception 'invalid_pools'; end if;

  insert into finance.battles(id, slug, title, capacity, opens_at, closes_at)
  values (p_id, p_slug, p_title, p_capacity, p_opens, p_closes);

  foreach v_spec in array p_pools loop
    if v_spec.asset is null or v_spec.entry_amount is null or v_spec.fee_bps is null then
      raise exception 'invalid_pools';
    end if;
    if v_spec.prize_bps is null
       or coalesce(cardinality(v_spec.prize_bps), 0) not between 1 and 100
       or (select sum(x) from unnest(v_spec.prize_bps) x) <> 10000
       or exists (select 1 from unnest(v_spec.prize_bps) x where x is null or x <= 0) then
      raise exception 'invalid_prize_split';
    end if;

    insert into finance.battle_pools values (
      p_id,
      v_spec.asset,
      v_spec.entry_amount,
      v_spec.fee_bps,
      v_spec.prize_bps,
      finance.account(v_spec.asset, 'pool', p_id::text),
      finance.account(v_spec.asset, 'bonus', p_id::text)
    );
  end loop;

  return p_id;
end $$;

create or replace function finance.open_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
begin
  select state into strict v_state from finance.battles where id = p_battle for update;
  if v_state <> 'draft' then raise exception 'battle_not_draft'; end if;
  if not exists(select 1 from finance.battle_pools where battle_id = p_battle) then raise exception 'invalid_pools'; end if;
  if exists(select 1 from finance.battle_pools p join finance.assets a on a.code = p.asset where p.battle_id = p_battle and not a.entry_enabled) then
    raise exception 'asset_not_enabled';
  end if;
  perform finance.assert_battle_funding(p_battle);
  update finance.battles set state = 'open' where id = p_battle;
end $$;

create or replace function finance.lock_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update finance.battles set state = 'locked' where id = p_battle and state = 'open';
  if not found then raise exception 'battle_not_open'; end if;
end $$;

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
  update finance.battles set state = 'cancelled' where id = p_battle;
  perform finance.assert_battle_funding(p_battle);
end $$;

create or replace function finance.settle_battle(p_battle uuid, p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_prev_ranked uuid[];
  v_evidence finance.match_evidence;
  v_count integer;
  v record;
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

  update finance.battles set state = 'settled' where id = p_battle;
end $$;

create or replace function finance.certify_relational_match_evidence(
  p_battle uuid,
  p_rules_version text,
  p_seed text,
  p_actions_digest text,
  p_evidence_digest text,
  p_ranked_users uuid[],
  p_scores numeric[],
  p_penalties numeric[],
  p_tie_breakers text[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_count integer;
  i integer;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  v_count := coalesce(cardinality(p_ranked_users), 0);
  if v_count = 0 or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
    or v_count <> (select count(*) from finance.entries where battle_id = p_battle)
    or v_count <> (select count(distinct u) from unnest(p_ranked_users) u)
    or exists (select 1 from unnest(p_ranked_users) u where not exists (select 1 from finance.entries where battle_id = p_battle and user_id = u))
  then
    raise exception 'invalid_results';
  end if;

  if length(p_evidence_digest) <> 64 or length(p_actions_digest) <> 64 then
    raise exception 'invalid_evidence_digest';
  end if;

  if cardinality(p_scores) <> v_count or cardinality(p_penalties) <> v_count or cardinality(p_tie_breakers) <> v_count then
    raise exception 'outcomes_count_mismatch';
  end if;

  insert into finance.match_evidence (
    battle_id, rules_version, seed, actions_digest, evidence_digest, ranked_users, certified_at
  ) values (
    p_battle, p_rules_version, p_seed, p_actions_digest, p_evidence_digest, p_ranked_users, clock_timestamp()
  );

  for i in 1..v_count loop
    insert into finance.match_outcomes (
      battle_id, user_id, rank, score, penalties, tie_breaker
    ) values (
      p_battle, p_ranked_users[i], i, p_scores[i], p_penalties[i], p_tie_breakers[i]
    );
  end loop;
end $$;

-- Public wrappers delegating to finance.*
create or replace function public.create_battle_relational(
  p_id uuid,
  p_slug text,
  p_title text,
  p_capacity integer,
  p_opens timestamptz,
  p_closes timestamptz,
  p_pools finance.battle_pool_spec[]
) returns uuid
language sql security definer set search_path = '' as $$
  select finance.create_battle_relational(p_id, p_slug, p_title, p_capacity, p_opens, p_closes, p_pools);
$$;

create or replace function public.open_battle(p_battle uuid) returns void
language sql security definer set search_path = '' as $$
  select finance.open_battle(p_battle);
$$;

create or replace function public.lock_battle(p_battle uuid) returns void
language sql security definer set search_path = '' as $$
  select finance.lock_battle(p_battle);
$$;

create or replace function public.cancel_battle(p_battle uuid) returns void
language sql security definer set search_path = '' as $$
  select finance.cancel_battle(p_battle);
$$;

create or replace function public.settle_battle(p_battle uuid, p_ranked_users uuid[]) returns void
language sql security definer set search_path = '' as $$
  select finance.settle_battle(p_battle, p_ranked_users);
$$;

create or replace function public.certify_relational_match_evidence(
  p_battle uuid,
  p_rules_version text,
  p_seed text,
  p_actions_digest text,
  p_evidence_digest text,
  p_ranked_users uuid[],
  p_scores numeric[],
  p_penalties numeric[],
  p_tie_breakers text[]
) returns void
language sql security definer set search_path = '' as $$
  select finance.certify_relational_match_evidence(
    p_battle, p_rules_version, p_seed, p_actions_digest, p_evidence_digest,
    p_ranked_users, p_scores, p_penalties, p_tie_breakers
  );
$$;

-- 2. Atomic Batch Action Recording
create type finance.player_action_spec as (
  sequence_num integer,
  action_type text,
  points numeric,
  penalties numeric,
  target_side text,
  multiplier numeric,
  action_metadata text,
  client_timestamp bigint
);

create or replace function finance.record_batch_actions(
  p_battle uuid,
  p_user uuid,
  p_actions finance.player_action_spec[]
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_action finance.player_action_spec;
  v_server_time bigint;
  v_count integer := 0;
begin
  if p_actions is null or cardinality(p_actions) = 0 then
    return 0;
  end if;

  v_server_time := (extract(epoch from clock_timestamp()) * 1000)::bigint;

  foreach v_action in array p_actions loop
    if v_action.sequence_num <= 0 then raise exception 'invalid_sequence_number'; end if;
    if v_action.action_type not in ('move', 'score', 'submission', 'timeout') then raise exception 'invalid_action_type'; end if;

    insert into finance.match_actions (
      battle_id, user_id, sequence_num, action_type, points, penalties, target_side, multiplier, action_metadata, payload, client_timestamp, server_timestamp
    ) values (
      p_battle, p_user, v_action.sequence_num, v_action.action_type,
      coalesce(v_action.points, 0), coalesce(v_action.penalties, 0),
      v_action.target_side, coalesce(v_action.multiplier, 1.0),
      coalesce(v_action.action_metadata, ''), null,
      coalesce(v_action.client_timestamp, v_server_time), v_server_time
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

-- 3. Anti-Spoofing Authenticated User Data Access
-- Enforce that authenticated callers can only query their own user ID
create or replace function finance.get_user_balances(p_user uuid)
returns table (
  asset text,
  decimals integer,
  available bigint,
  entry_enabled boolean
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
    a.code as asset,
    a.decimals::integer,
    coalesce(w.balance, 0)::bigint as available,
    a.entry_enabled
  from finance.assets a
  left join finance.accounts w on w.asset = a.code and w.owner_id = p_user and w.purpose = 'user'
  order by a.code;
end $$;

create or replace function finance.get_user_activity(p_user uuid, p_limit integer default 50)
returns table (
  id uuid,
  asset text,
  amount bigint,
  kind text,
  created_at timestamptz,
  incoming boolean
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
    x.id,
    x.asset,
    x.amount::bigint,
    x.kind,
    x.created_at,
    (c.owner_id is not distinct from p_user) as incoming
  from finance.transfers x
  join finance.accounts d on d.id = x.debit_account
  join finance.accounts c on c.id = x.credit_account
  where d.owner_id = p_user or c.owner_id = p_user
  order by x.created_at desc, x.id desc
  limit p_limit;
end $$;

create or replace function finance.get_user_receipts(p_user uuid, p_limit integer default 50)
returns table (
  id uuid,
  battle_id uuid,
  title text,
  asset text,
  created_at timestamptz,
  state text,
  rank integer,
  asset_rank integer,
  outcome text,
  entry_amount bigint,
  base_amount bigint,
  bonus_amount bigint,
  refund_amount bigint,
  returned_amount bigint,
  net_amount bigint,
  financial_result text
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
  with recent as (
    select * from finance.entries
    where user_id = p_user
    order by created_at desc, id desc
    limit p_limit
  ), receipts as (
    select
      e.id,
      e.battle_id,
      b.title,
      e.asset,
      e.created_at,
      b.state,
      r.rank,
      r.asset_rank,
      case
        when b.state = 'cancelled' then 'refunded'
        when b.state <> 'settled' then 'pending'
        when r.prize_eligible then 'prize'
        else 'no_prize'
      end as outcome,
      e.amount::bigint as entry_amount,
      coalesce(a.base_amount, 0)::bigint as base_amount,
      coalesce(a.bonus_amount, 0)::bigint as bonus_amount,
      case when b.state = 'cancelled' then e.amount::bigint else 0::bigint end as refund_amount,
      case
        when b.state = 'cancelled' then e.amount::bigint
        when b.state = 'settled' then (coalesce(a.base_amount, 0)::bigint + coalesce(a.bonus_amount, 0)::bigint)
        else null
      end as returned_amount
    from recent e
    join finance.battles b on b.id = e.battle_id
    join lateral finance.entry_allocation(e.battle_id) r on r.entry_id = e.id
    left join finance.awards a on a.battle_id = e.battle_id and a.user_id = e.user_id
  )
  select
    rc.id,
    rc.battle_id,
    rc.title,
    rc.asset,
    rc.created_at,
    rc.state,
    rc.rank,
    rc.asset_rank,
    rc.outcome,
    rc.entry_amount,
    rc.base_amount,
    rc.bonus_amount,
    rc.refund_amount,
    rc.returned_amount,
    case when rc.returned_amount is null then null else (rc.returned_amount - rc.entry_amount) end as net_amount,
    case
      when rc.returned_amount is null then 'pending'
      when rc.returned_amount > rc.entry_amount then 'gain'
      when rc.returned_amount < rc.entry_amount then 'loss'
      else 'break_even'
    end as financial_result
  from receipts rc;
end $$;

create or replace function finance.get_user_ledger_relational(p_user uuid, p_limit integer default 50)
returns table (
  transfer_id uuid,
  created_at timestamptz,
  asset text,
  amount bigint,
  kind text,
  operation_key text,
  incoming boolean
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
  select l.transfer_id, l.created_at, l.asset, l.amount::bigint, l.kind, l.operation_key, l.incoming
  from finance.v_user_ledger l
  where l.user_id = p_user
  order by l.created_at desc, l.transfer_id desc
  limit p_limit;
end $$;

-- Identity-bound zero-argument or limit-only procedures for authenticated clients
create or replace function finance.my_balances()
returns table (
  asset text,
  decimals integer,
  available bigint,
  entry_enabled boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  return query select * from finance.get_user_balances(v_user);
end $$;

create or replace function finance.my_activity(p_limit integer default 50)
returns table (
  id uuid,
  asset text,
  amount bigint,
  kind text,
  created_at timestamptz,
  incoming boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  return query select * from finance.get_user_activity(v_user, p_limit);
end $$;

create or replace function finance.my_receipts(p_limit integer default 50)
returns table (
  id uuid,
  battle_id uuid,
  title text,
  asset text,
  created_at timestamptz,
  state text,
  rank integer,
  asset_rank integer,
  outcome text,
  entry_amount bigint,
  base_amount bigint,
  bonus_amount bigint,
  refund_amount bigint,
  returned_amount bigint,
  net_amount bigint,
  financial_result text
)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  return query select * from finance.get_user_receipts(v_user, p_limit);
end $$;

create or replace function finance.my_ledger(p_limit integer default 50)
returns table (
  transfer_id uuid,
  created_at timestamptz,
  asset text,
  amount bigint,
  kind text,
  operation_key text,
  incoming boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  return query select * from finance.get_user_ledger_relational(v_user, p_limit);
end $$;

-- 4. Pure Relational User Financial Profile
create or replace function finance.get_user_financial_profile(p_user uuid)
returns table (
  user_id uuid,
  available_credits bigint,
  available_sol bigint,
  total_entries_count bigint,
  total_winnings_credits bigint,
  total_winnings_sol bigint,
  total_deposits_count bigint,
  total_withdrawals_count bigint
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
    coalesce((select sum(aw.base_amount + aw.bonus_amount) from finance.awards aw where aw.user_id = p_user and aw.asset = 'CREDITS'), 0)::bigint as total_winnings_credits,
    coalesce((select sum(aw.base_amount + aw.bonus_amount) from finance.awards aw where aw.user_id = p_user and aw.asset in ('SOL', 'SOL_DEVNET')), 0)::bigint as total_winnings_sol,
    (select count(*)::bigint from finance.solana_deposits d where d.user_id = p_user) as total_deposits_count,
    (select count(*)::bigint from finance.withdrawals w where w.user_id = p_user) as total_withdrawals_count;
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
  total_withdrawals_count bigint
)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  return query select * from finance.get_user_financial_profile(v_user);
end $$;

-- 5. Privileges and Isolation
grant execute on function finance.create_battle_relational(uuid, text, text, integer, timestamptz, timestamptz, finance.battle_pool_spec[]) to service_role;
grant execute on function finance.open_battle(uuid) to service_role;
grant execute on function finance.lock_battle(uuid) to service_role;
grant execute on function finance.cancel_battle(uuid) to service_role;
grant execute on function finance.settle_battle(uuid, uuid[]) to service_role;
grant execute on function finance.certify_relational_match_evidence(uuid, text, text, text, text, uuid[], numeric[], numeric[], text[]) to service_role;
grant execute on function finance.record_batch_actions(uuid, uuid, finance.player_action_spec[]) to service_role;

grant execute on function finance.get_user_balances(uuid) to authenticated, service_role;
grant execute on function finance.get_user_activity(uuid, integer) to authenticated, service_role;
grant execute on function finance.get_user_receipts(uuid, integer) to authenticated, service_role;
grant execute on function finance.get_user_ledger_relational(uuid, integer) to authenticated, service_role;
grant execute on function finance.get_user_financial_profile(uuid) to authenticated, service_role;

grant execute on function finance.my_balances() to authenticated;
grant execute on function finance.my_activity(integer) to authenticated;
grant execute on function finance.my_receipts(integer) to authenticated;
grant execute on function finance.my_ledger(integer) to authenticated;
grant execute on function finance.my_financial_profile() to authenticated;

commit;
