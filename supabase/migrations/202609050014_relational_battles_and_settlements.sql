-- Migration 014: Full Relational Battles, Native Array Settlements, and Typed Match Actions
-- Migrates battle pool specifications, settlement rankings, and match actions from JSON to pure SQL.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Relational Battle Pool Specification Type
create type finance.battle_pool_spec as (
  asset text,
  entry_amount bigint,
  fee_bps integer,
  prize_bps integer[]
);

-- 2. Pure Relational create_battle_relational RPC
create or replace function public.create_battle_relational(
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

-- Update JSON create_battle to unpack into battle_pool_spec[] and delegate
create or replace function public.create_battle(
  p_id uuid,
  p_slug text,
  p_title text,
  p_capacity integer,
  p_opens timestamptz,
  p_closes timestamptz,
  p_pools jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
  v_bps integer[];
  v_asset text;
  v_specs finance.battle_pool_spec[] := array[]::finance.battle_pool_spec[];
begin
  if jsonb_typeof(p_pools) is distinct from 'array' then raise exception 'invalid_pools'; end if;
  if jsonb_array_length(p_pools) not between 1 and 3 then raise exception 'invalid_pools'; end if;

  for v in select value from jsonb_array_elements(p_pools) loop
    if jsonb_typeof(v) is distinct from 'object' then raise exception 'invalid_pools'; end if;
    v_asset := v->>'asset';
    if jsonb_typeof(v->'prize_bps') is distinct from 'array' then raise exception 'invalid_prize_split'; end if;
    select array_agg(value::integer order by ord) into v_bps from jsonb_array_elements_text(v->'prize_bps') with ordinality t(value,ord);

    v_specs := array_append(v_specs, row(v_asset, (v->>'entry_amount')::bigint, (v->>'fee_bps')::integer, v_bps)::finance.battle_pool_spec);
  end loop;

  return public.create_battle_relational(p_id, p_slug, p_title, p_capacity, p_opens, p_closes, v_specs);
end $$;

-- 3. Native Array Column in finance.settlements
alter table finance.settlements add column if not exists ranked_users uuid[];

-- Backfill existing settlements
update finance.settlements
set ranked_users = (
  select array_agg((v->>0)::uuid)
  from jsonb_array_elements(results) v
)
where ranked_users is null;

-- Update settle_battle to compare rankings natively via PostgreSQL uuid[] array equality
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

  -- Insert both native SQL array and jsonb for full backwards compatibility
  insert into finance.settlements (battle_id, results, ranked_users, created_at)
  values (p_battle, to_jsonb(p_ranked_users), p_ranked_users, clock_timestamp());

  update finance.battles set state = 'settled' where id = p_battle;
end $$;

-- 4. Typed Relational Columns in finance.match_actions
alter table finance.match_actions add column if not exists points numeric(12, 4) not null default 0;
alter table finance.match_actions add column if not exists penalties numeric(12, 4) not null default 0;
alter table finance.match_actions add column if not exists target_side text check (target_side is null or target_side in ('A', 'B'));
alter table finance.match_actions add column if not exists multiplier numeric(6, 2) not null default 1.0;
alter table finance.match_actions add column if not exists action_metadata text not null default '';

-- 5. Stored Procedure for recording pure relational actions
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
    p_battle, p_user, p_sequence_num, p_action_type, p_points, p_penalties, p_target_side, p_multiplier, p_metadata, '{}'::jsonb, coalesce(p_client_timestamp, v_server_time), v_server_time
  ) returning id into v_id;

  return v_id;
end $$;

-- Permissions
revoke all on function public.create_battle_relational(uuid, text, text, integer, timestamptz, timestamptz, finance.battle_pool_spec[]) from public, anon, authenticated;
grant execute on function public.create_battle_relational(uuid, text, text, integer, timestamptz, timestamptz, finance.battle_pool_spec[]) to service_role;
grant execute on function finance.record_relational_action(uuid, uuid, integer, text, numeric, numeric, text, numeric, text, bigint) to service_role;

commit;
