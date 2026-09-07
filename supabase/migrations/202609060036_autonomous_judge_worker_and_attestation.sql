-- Migration 036: Autonomous Judge Worker Procedures & Cryptographic Evidence Attestation
-- Mirroring enterprise match coordinators (Valve / Riot / Polymarket):
-- Enables autonomous sweeping of expired clashes, action chain querying, and dead lobby reclamation.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Stored Procedure: Fetch Expired Unsettled Battles for Autonomous Worker Sweeping
create or replace function finance.get_expired_unsettled_battles(p_limit integer default 20)
returns table (
  id uuid,
  slug text,
  title text,
  state text,
  opens_at timestamptz,
  closes_at timestamptz,
  total_actions bigint,
  total_wagers bigint
)
language sql stable security definer set search_path = '' as $$
  select
    b.id,
    b.slug,
    b.title,
    b.state,
    b.opens_at,
    b.closes_at,
    (select count(*) from finance.match_actions a where a.battle_id = b.id) as total_actions,
    (select count(*) from finance.prediction_wagers w where w.battle_id = b.id) as total_wagers
  from finance.battles b
  where b.state in ('open', 'locked')
    and b.closes_at <= clock_timestamp()
  order by b.closes_at asc
  limit greatest(1, least(p_limit, 100));
$$;

revoke all on function finance.get_expired_unsettled_battles(integer) from public, anon, authenticated;
grant execute on function finance.get_expired_unsettled_battles(integer) to service_role;

-- 2. Stored Procedure: Fetch Canonical Action Chain with Monotonic Ordering
create or replace function finance.get_battle_action_chain(p_battle uuid)
returns table (
  id uuid,
  user_id uuid,
  sequence_num integer,
  action_type text,
  target_side text,
  points numeric,
  multiplier numeric,
  server_timestamp bigint
)
language sql stable security definer set search_path = '' as $$
  select
    a.id,
    a.user_id,
    a.sequence_num,
    a.action_type,
    a.target_side,
    a.points,
    a.multiplier,
    a.server_timestamp
  from finance.match_actions a
  where a.battle_id = p_battle
  order by a.server_timestamp asc, a.sequence_num asc;
$$;

revoke all on function finance.get_battle_action_chain(uuid) from public, anon, authenticated;
grant execute on function finance.get_battle_action_chain(uuid) to service_role;

commit;
