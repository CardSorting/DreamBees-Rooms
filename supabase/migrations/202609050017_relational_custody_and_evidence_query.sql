-- Migration 017: Relational Custody Configuration and Certified Match Summary
-- Replaces to_jsonb(v) in solana_custody_config with a pure relational query and adds relational match summary procedures.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Pure Relational Function for Solana Custody Configuration
create or replace function finance.get_solana_custody_relational(p_asset text)
returns table (
  asset text,
  genesis_hash text,
  treasury text,
  deposits_enabled boolean,
  withdrawals_enabled boolean,
  processing_enabled boolean
)
language sql stable security definer set search_path = '' as $$
  select asset, genesis_hash, treasury, deposits_enabled, withdrawals_enabled, processing_enabled
  from finance.solana_custody
  where asset = p_asset;
$$;

-- Refactor public.solana_custody_config to delegate to relational function
create or replace function public.solana_custody_config(p_asset text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
begin
  select * into r from finance.get_solana_custody_relational(p_asset);
  if not found or r.asset is null then
    raise exception 'custody_not_configured';
  end if;
  return jsonb_build_object(
    'asset', r.asset,
    'genesis_hash', r.genesis_hash,
    'treasury', r.treasury,
    'deposits_enabled', r.deposits_enabled,
    'withdrawals_enabled', r.withdrawals_enabled,
    'processing_enabled', r.processing_enabled
  );
end $$;

-- 2. Pure Relational Query for Certified Evidence (without legacy outcomes jsonb)
create or replace function finance.get_certified_evidence(p_battle uuid)
returns table (
  battle_id uuid,
  rules_version text,
  seed text,
  actions_digest text,
  evidence_digest text,
  ranked_users uuid[],
  certified_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select battle_id, rules_version, seed, actions_digest, evidence_digest, ranked_users, certified_at
  from finance.match_evidence
  where battle_id = p_battle;
$$;

-- 3. Pure Relational Battle Match Summary Procedure
create or replace function finance.get_battle_match_summary(p_battle uuid)
returns table (
  battle_id uuid,
  title text,
  state text,
  certified_at timestamptz,
  rules_version text,
  ranked_users uuid[],
  winner_id uuid,
  winner_score numeric,
  total_actions bigint
)
language sql stable security definer set search_path = '' as $$
  select
    b.id as battle_id,
    b.title,
    b.state,
    e.certified_at,
    e.rules_version,
    e.ranked_users,
    (select o.user_id from finance.match_outcomes o where o.battle_id = b.id and o.rank = 1 limit 1) as winner_id,
    (select o.score from finance.match_outcomes o where o.battle_id = b.id and o.rank = 1 limit 1) as winner_score,
    (select count(*)::bigint from finance.match_actions a where a.battle_id = b.id) as total_actions
  from finance.battles b
  left join finance.match_evidence e on e.battle_id = b.id
  where b.id = p_battle;
$$;

-- Privileges
revoke all on function public.solana_custody_config(text) from public, anon, authenticated;
grant execute on function public.solana_custody_config(text) to service_role;
grant execute on function finance.get_solana_custody_relational(text) to service_role;
grant execute on function finance.get_certified_evidence(uuid) to authenticated, service_role;
grant execute on function finance.get_battle_match_summary(uuid) to authenticated, service_role;

commit;
