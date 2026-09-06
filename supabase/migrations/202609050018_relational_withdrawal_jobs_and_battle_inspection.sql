-- Migration 018: Relational Withdrawal Jobs, Battle Inspection, and Evidence Compatibility Adapter
-- Migrates legacy withdrawal job queries and battle inspection from raw tables and untyped JSON
-- to strongly-typed PostgreSQL relational views and security definer inspection procedures.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Pure Relational Withdrawal Jobs View
create or replace view finance.v_withdrawal_jobs as
select
  w.id,
  w.user_id,
  w.asset,
  w.address,
  w.amount,
  w.state,
  w.signature,
  w.signed_transaction,
  w.last_valid_block_height,
  w.signed_transaction_hash,
  w.lease_token,
  w.lease_worker,
  w.lease_until,
  w.claim_count,
  w.created_at
from finance.withdrawals w
where w.state in ('queued', 'signed')
order by w.created_at, w.id;

-- 2. Pure Relational Set-Returning Procedure for Withdrawal Jobs
create or replace function finance.get_withdrawal_jobs_relational(
  p_limit integer default 100,
  p_state text default null
)
returns setof finance.v_withdrawal_jobs
language sql stable security definer set search_path = '' as $$
  select *
  from finance.v_withdrawal_jobs
  where (p_state is null or state = p_state)
  limit p_limit;
$$;

-- Refactor legacy public.withdrawal_jobs to delegate to the relational view
create or replace function public.withdrawal_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', j.id,
      'user_id', j.user_id,
      'asset', j.asset,
      'address', j.address,
      'amount', j.amount::text,
      'state', j.state,
      'signature', j.signature,
      'signed_transaction', j.signed_transaction,
      'last_valid_block_height', case when j.last_valid_block_height is null then null else j.last_valid_block_height::text end
    )
  ), '[]'::jsonb)
  from (select * from finance.v_withdrawal_jobs limit 100) j;
$$;

-- 3. Pure Relational Battle Inspection Functions
create or replace function finance.get_battle_info(p_battle uuid)
returns table (
  id uuid,
  slug text,
  title text,
  capacity integer,
  opens_at timestamptz,
  closes_at timestamptz,
  state text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select id, slug, title, capacity, opens_at, closes_at, state, created_at
  from finance.battles
  where id = p_battle;
$$;

create or replace function finance.get_battle_entrants(p_battle uuid)
returns table (
  id uuid,
  user_id uuid,
  asset text,
  amount bigint,
  fee_bps integer,
  prize_bps integer[],
  transfer_id uuid,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select e.id, e.user_id, e.asset, e.amount, p.fee_bps, p.prize_bps, e.transfer_id, e.created_at
  from finance.entries e
  join finance.battle_pools p on p.battle_id = e.battle_id and p.asset = e.asset
  where e.battle_id = p_battle
  order by e.created_at asc, e.user_id asc;
$$;

create or replace function finance.get_battle_match_actions(p_battle uuid)
returns table (
  id uuid,
  user_id uuid,
  sequence_num integer,
  action_type text,
  points numeric,
  penalties numeric,
  target_side text,
  multiplier numeric,
  action_metadata text,
  payload jsonb,
  client_timestamp bigint,
  server_timestamp bigint
)
language sql stable security definer set search_path = '' as $$
  select id, user_id, sequence_num, action_type, points, penalties, target_side, multiplier, action_metadata, payload, client_timestamp, server_timestamp
  from finance.match_actions
  where battle_id = p_battle
  order by server_timestamp asc, sequence_num asc;
$$;

-- 4. Legacy Evidence Adapter: bridges public.certify_battle_evidence to pure relational tables
create or replace function public.certify_battle_evidence(
  p_battle uuid,
  p_rules_version text,
  p_seed text,
  p_actions_digest text,
  p_evidence_digest text,
  p_ranked_users uuid[],
  p_outcomes jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_scores numeric[];
  v_penalties numeric[];
  v_tie_breakers numeric[];
  v_outcome jsonb;
begin
  if p_outcomes is not null and jsonb_typeof(p_outcomes) = 'array' then
    for v_outcome in select * from jsonb_array_elements(p_outcomes) loop
      v_scores := array_append(v_scores, coalesce((v_outcome->>'score')::numeric, 0));
      v_penalties := array_append(v_penalties, coalesce((v_outcome->>'penalties')::numeric, 0));
      v_tie_breakers := array_append(v_tie_breakers, coalesce((v_outcome->>'tieBreaker')::numeric, 0));
    end loop;
  end if;

  perform public.certify_relational_match_evidence(
    p_battle,
    p_rules_version,
    p_seed,
    p_actions_digest,
    p_evidence_digest,
    p_ranked_users,
    coalesce(v_scores, array[]::numeric[]),
    coalesce(v_penalties, array[]::numeric[]),
    coalesce(v_tie_breakers, array[]::numeric[])
  );
end $$;

-- 5. Privileges and Strict Whitelist Isolation
revoke all on function public.withdrawal_jobs() from public, anon, authenticated, service_role;
revoke all on function public.certify_battle_evidence(uuid, text, text, text, text, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.certify_battle_evidence(uuid, text, text, text, text, uuid[], jsonb) to service_role;

grant select on finance.v_withdrawal_jobs to service_role;
grant execute on function finance.get_withdrawal_jobs_relational(integer, text) to service_role;
grant execute on function finance.get_battle_info(uuid) to authenticated, anon, service_role;
grant execute on function finance.get_battle_entrants(uuid) to service_role;
grant execute on function finance.get_battle_match_actions(uuid) to service_role;

commit;
