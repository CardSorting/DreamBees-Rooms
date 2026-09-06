-- Migration 019: Relational Schema Pruning, Pure Relational Settlements, and User Ledger Views
-- Drops NOT NULL on legacy JSON columns, eliminates to_jsonb in settlements,
-- enriches settlement rankings with certified match metrics, and introduces pure relational user ledger views.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Drop NOT NULL on legacy JSON columns and set defaults to NULL
alter table finance.match_evidence alter column outcomes drop not null;
alter table finance.match_evidence alter column outcomes set default null;

alter table finance.settlements alter column results drop not null;
alter table finance.settlements alter column results set default null;

alter table finance.match_actions alter column payload drop not null;
alter table finance.match_actions alter column payload set default null;

-- 2. Pure Relational settle_battle: eliminates to_jsonb(p_ranked_users)
create or replace function public.settle_battle(p_battle uuid, p_ranked_users uuid[]) returns void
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

  -- If authoritative evidence was certified for this battle, rankings MUST match native array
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

  -- Pure relational settlement insertion without to_jsonb
  insert into finance.settlements (battle_id, ranked_users, created_at)
  values (p_battle, p_ranked_users, clock_timestamp());

  update finance.battles set state = 'settled' where id = p_battle;
end $$;

-- 3. Pure Relational certify_relational_match_evidence: eliminates dummy '[]'::jsonb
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

  -- Pure relational insertion without outcomes jsonb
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

-- 4. Pure Relational record_relational_action: sets payload null
create or replace function finance.record_relational_action(
  p_battle uuid,
  p_user uuid,
  p_sequence_num integer,
  p_action_type text,
  p_points numeric default 0,
  p_penalties numeric default 0,
  p_target_side text default null,
  p_multiplier numeric default 1.0,
  p_metadata text default '',
  p_client_timestamp bigint default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_server_time bigint;
begin
  if p_sequence_num <= 0 then raise exception 'invalid_sequence_number'; end if;
  if p_action_type not in ('move', 'score', 'submission', 'timeout') then raise exception 'invalid_action_type'; end if;

  v_server_time := (extract(epoch from clock_timestamp()) * 1000)::bigint;

  insert into finance.match_actions (
    battle_id, user_id, sequence_num, action_type, points, penalties, target_side, multiplier, action_metadata, payload, client_timestamp, server_timestamp
  ) values (
    p_battle, p_user, p_sequence_num, p_action_type, p_points, p_penalties, p_target_side, p_multiplier, p_metadata, null, coalesce(p_client_timestamp, v_server_time), v_server_time
  ) returning id into v_id;

  return v_id;
end $$;

-- 5. Enriched Settlement Rankings view and inspection function
drop view if exists finance.v_settlement_rankings cascade;
create or replace view finance.v_settlement_rankings as
select
  s.battle_id,
  s.created_at as settled_at,
  r.user_id,
  r.rank,
  a.asset,
  coalesce(a.base_amount, 0)::bigint as base_amount,
  coalesce(a.bonus_amount, 0)::bigint as bonus_amount,
  o.score,
  o.penalties,
  coalesce(o.tie_breaker, 'none') as tie_breaker
from finance.settlements s
join finance.results r on r.battle_id = s.battle_id
left join finance.awards a on a.battle_id = s.battle_id and a.user_id = r.user_id
left join finance.match_outcomes o on o.battle_id = s.battle_id and o.user_id = r.user_id;

drop function if exists finance.get_settlement_rankings(uuid);
create or replace function finance.get_settlement_rankings(p_battle uuid)
returns table (
  rank integer,
  user_id uuid,
  asset text,
  base_amount bigint,
  bonus_amount bigint,
  score numeric,
  penalties numeric,
  tie_breaker text
)
language sql stable security definer set search_path = '' as $$
  select v.rank, v.user_id, v.asset, v.base_amount, v.bonus_amount, v.score, v.penalties, v.tie_breaker
  from finance.v_settlement_rankings v
  where v.battle_id = p_battle
  order by v.rank asc;
$$;

-- 6. Pure Relational User Ledger Movement View & Procedures
create or replace view finance.v_user_ledger as
select
  t.id as transfer_id,
  t.created_at,
  t.asset,
  t.amount,
  t.kind,
  t.operation_key,
  coalesce(a_cred.owner_id, a_deb.owner_id) as user_id,
  (a_cred.purpose = 'user') as incoming
from finance.transfers t
left join finance.accounts a_deb on a_deb.id = t.debit_account
left join finance.accounts a_cred on a_cred.id = t.credit_account
where a_deb.purpose = 'user' or a_cred.purpose = 'user';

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
language sql stable security definer set search_path = '' as $$
  select transfer_id, created_at, asset, amount, kind, operation_key, incoming
  from finance.v_user_ledger
  where user_id = p_user
  order by created_at desc, transfer_id desc
  limit p_limit;
$$;

create or replace function finance.get_user_activity(p_user uuid, p_limit integer default 50)
returns table (
  id uuid,
  asset text,
  amount bigint,
  kind text,
  created_at timestamptz,
  incoming boolean
)
language sql stable security definer set search_path = '' as $$
  select transfer_id as id, asset, amount, kind, created_at, incoming
  from finance.v_user_ledger
  where user_id = p_user
  order by created_at desc, transfer_id desc
  limit p_limit;
$$;

-- 7. Authoritative Battle Full Status Procedure
create or replace function finance.get_battle_full_status(p_battle uuid)
returns table (
  battle_id uuid,
  slug text,
  title text,
  capacity integer,
  state text,
  opens_at timestamptz,
  closes_at timestamptz,
  entrant_count bigint,
  certified_at timestamptz,
  settled_at timestamptz,
  winner_id uuid,
  winner_score numeric,
  is_valid_allocation boolean
)
language sql stable security definer set search_path = '' as $$
  select
    b.id as battle_id,
    b.slug,
    b.title,
    b.capacity,
    b.state,
    b.opens_at,
    b.closes_at,
    (select count(*)::bigint from finance.entries e where e.battle_id = b.id) as entrant_count,
    e.certified_at,
    s.created_at as settled_at,
    (select o.user_id from finance.match_outcomes o where o.battle_id = b.id and o.rank = 1 limit 1) as winner_id,
    (select o.score from finance.match_outcomes o where o.battle_id = b.id and o.rank = 1 limit 1) as winner_score,
    finance.battle_allocation_valid(b.id) as is_valid_allocation
  from finance.battles b
  left join finance.match_evidence e on e.battle_id = b.id
  left join finance.settlements s on s.battle_id = b.id
  where b.id = p_battle;
$$;

-- 8. Privileges and Isolation
grant select on finance.v_settlement_rankings to authenticated, service_role;
grant execute on function finance.get_settlement_rankings(uuid) to authenticated, service_role;
grant select on finance.v_user_ledger to service_role;
grant execute on function finance.get_user_ledger_relational(uuid, integer) to authenticated, service_role;
grant execute on function finance.get_battle_full_status(uuid) to authenticated, anon, service_role;

commit;
