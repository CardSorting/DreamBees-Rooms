-- Migration 023: In-Database Deterministic Match Judging, Autonomous Certification & Settlement, Real-Time Battle Momentum Evaluator, and Round Analytics
-- Enables pure SQL tournament resolution, real-time momentum calculation, and autonomous ACID settlement.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Real-Time Battle Momentum Evaluator
create or replace function finance.evaluate_battle_momentum(
  p_battle uuid,
  p_time_left numeric default 0
)
returns table (
  votes_a integer,
  votes_b integer,
  leader_side text,
  lead_margin integer,
  tension_multiplier numeric,
  underdog_side text,
  underdog_rage_eligible boolean,
  sudden_death_eligible boolean,
  recommended_counter_target text,
  recommended_counter_power integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_votes_a integer;
  v_votes_b integer;
  v_margin integer;
  v_leader text;
  v_underdog text;
  v_sudden_death boolean;
  v_micro record;
begin
  select
    coalesce(sum(case when target_side = 'A' then greatest(1, points::integer) else 0 end), 0)::integer,
    coalesce(sum(case when target_side = 'B' then greatest(1, points::integer) else 0 end), 0)::integer
  into v_votes_a, v_votes_b
  from finance.match_actions
  where battle_id = p_battle;

  v_margin := abs(v_votes_a - v_votes_b);

  if v_votes_a > v_votes_b then
    v_leader := 'A';
    v_underdog := 'B';
  elsif v_votes_b > v_votes_a then
    v_leader := 'B';
    v_underdog := 'A';
  else
    v_leader := 'TIE';
    v_underdog := 'NONE';
  end if;

  v_sudden_death := (p_time_left <= 0 and v_margin <= 3);

  select * into v_micro from finance.compute_balanced_micro_vote(v_votes_a, v_votes_b, p_time_left, 12, 'default');

  return query select
    v_votes_a,
    v_votes_b,
    v_leader,
    v_margin,
    v_micro.tension_multiplier,
    v_underdog,
    v_micro.is_rage_triggered,
    v_sudden_death,
    v_micro.target_side,
    v_micro.vote_amount;
end $$;

-- 2. In-Database Deterministic Match Evaluator
create or replace function finance.evaluate_match_relational(
  p_battle uuid,
  p_seed text default null
)
returns table (
  rank integer,
  user_id uuid,
  points numeric,
  penalties numeric,
  tie_breaker text,
  is_dnf boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_seed text;
begin
  v_seed := coalesce(p_seed, p_battle::text);

  return query
  with entrant_actions as (
    select
      e.user_id,
      coalesce(sum(floor(a.points)), 0)::numeric as user_points,
      coalesce(sum(floor(a.penalties)), 0)::numeric as user_penalties,
      coalesce(max(a.server_timestamp), 0)::bigint as last_action_ts,
      (count(a.id) = 0) as user_is_dnf
    from finance.entries e
    left join finance.match_actions a on a.battle_id = e.battle_id and a.user_id = e.user_id
    where e.battle_id = p_battle
    group by e.user_id
  ),
  ordered_entrants as (
    select
      ea.user_id,
      ea.user_points,
      case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end as effective_penalties,
      case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end as effective_completed_at,
      ea.user_is_dnf,
      row_number() over (
        order by
          ea.user_is_dnf asc,
          ea.user_points desc,
          case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end asc,
          case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end asc,
          encode(sha256((v_seed || ':' || ea.user_id::text)::bytea), 'hex') asc
      )::integer as user_rank,
      lag(ea.user_points) over (
        order by
          ea.user_is_dnf asc,
          ea.user_points desc,
          case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end asc,
          case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end asc,
          encode(sha256((v_seed || ':' || ea.user_id::text)::bytea), 'hex') asc
      ) as prev_points,
      lag(case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end) over (
        order by
          ea.user_is_dnf asc,
          ea.user_points desc,
          case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end asc,
          case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end asc,
          encode(sha256((v_seed || ':' || ea.user_id::text)::bytea), 'hex') asc
      ) as prev_completed_at,
      lag(case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end) over (
        order by
          ea.user_is_dnf asc,
          ea.user_points desc,
          case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end asc,
          case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end asc,
          encode(sha256((v_seed || ':' || ea.user_id::text)::bytea), 'hex') asc
      ) as prev_penalties,
      lag(ea.user_is_dnf) over (
        order by
          ea.user_is_dnf asc,
          ea.user_points desc,
          case when ea.user_is_dnf then 9223372036854775807::bigint else ea.last_action_ts end asc,
          case when ea.user_is_dnf then 9999::numeric else ea.user_penalties end asc,
          encode(sha256((v_seed || ':' || ea.user_id::text)::bytea), 'hex') asc
      ) as prev_is_dnf
    from entrant_actions ea
  )
  select
    oe.user_rank as rank,
    oe.user_id,
    oe.user_points as points,
    oe.effective_penalties as penalties,
    case
      when oe.prev_points is not null and oe.prev_points = oe.user_points and not oe.user_is_dnf and not coalesce(oe.prev_is_dnf, false) then
        case
          when oe.prev_completed_at <> oe.effective_completed_at then 'completion_time'
          when oe.prev_penalties <> oe.effective_penalties then 'fewest_penalties'
          else 'seed_hash'
        end
      else 'none'
    end as tie_breaker,
    oe.user_is_dnf as is_dnf
  from ordered_entrants oe
  order by oe.user_rank asc;
end $$;

-- 3. Autonomous In-Database Tournament Certifier & Settler
create or replace function finance.certify_and_settle_battle(
  p_battle uuid,
  p_seed text default null
)
returns table (
  battle_id uuid,
  ranked_users uuid[],
  winner uuid,
  evidence_digest text,
  settled_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_seed text;
  v_ranked_users uuid[];
  v_scores numeric[];
  v_penalties numeric[];
  v_tie_breakers text[];
  v_actions_digest text;
  v_evidence_digest text;
  v_count integer;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  v_seed := coalesce(p_seed, encode(sha256((p_battle::text || ':autonomous_seed')::bytea), 'hex'));

  select
    array_agg(r.user_id order by r.rank),
    array_agg(r.points order by r.rank),
    array_agg(r.penalties order by r.rank),
    array_agg(r.tie_breaker order by r.rank),
    count(*)
  into v_ranked_users, v_scores, v_penalties, v_tie_breakers, v_count
  from finance.evaluate_match_relational(p_battle, v_seed) r;

  if v_count = 0 or v_ranked_users is null then
    raise exception 'no_entrants_to_certify';
  end if;

  v_actions_digest := encode(
    sha256(
      coalesce(
        (select string_agg(act.id::text || ':' || act.sequence_num::text || ':' || act.points::text, ',' order by act.sequence_num)
         from finance.match_actions act where act.battle_id = p_battle),
        'empty_actions'
      )::bytea
    ),
    'hex'
  );

  v_evidence_digest := encode(
    sha256(
      (p_battle::text || ':' || v_seed || ':' || v_actions_digest || ':' || array_to_string(v_ranked_users, ','))::bytea
    ),
    'hex'
  );

  -- Authoritatively certify evidence
  perform finance.certify_relational_match_evidence(
    p_battle,
    'v1.0.0-sql',
    v_seed,
    v_actions_digest,
    v_evidence_digest,
    v_ranked_users,
    v_scores,
    v_penalties,
    v_tie_breakers
  );

  -- Authoritatively settle prize pool payouts
  perform finance.settle_battle(p_battle, v_ranked_users);

  return query select
    p_battle,
    v_ranked_users,
    v_ranked_users[1],
    v_evidence_digest,
    clock_timestamp();
end $$;

-- 4. Battle Round Analytics View & Procedure
create or replace view finance.v_battle_round_analytics as
select
  a.battle_id,
  count(*)::bigint as total_actions,
  count(distinct a.user_id)::integer as unique_players,
  coalesce(sum(a.points), 0)::numeric as total_points,
  coalesce(sum(a.penalties), 0)::numeric as total_penalties,
  min(a.server_timestamp)::bigint as first_action_ts,
  max(a.server_timestamp)::bigint as last_action_ts,
  case
    when max(a.server_timestamp) > min(a.server_timestamp) then
      round((count(*)::numeric / ((max(a.server_timestamp) - min(a.server_timestamp))::numeric / 60000.0)), 2)
    else count(*)::numeric
  end as apm
from finance.match_actions a
group by a.battle_id;

create or replace function finance.get_battle_round_analytics(p_battle uuid)
returns table (
  battle_id uuid,
  total_actions bigint,
  unique_players integer,
  total_points numeric,
  total_penalties numeric,
  first_action_ts bigint,
  last_action_ts bigint,
  apm numeric
)
language sql stable security definer set search_path = '' as $$
  select
    battle_id,
    total_actions,
    unique_players,
    total_points,
    total_penalties,
    first_action_ts,
    last_action_ts,
    apm
  from finance.v_battle_round_analytics
  where battle_id = p_battle;
$$;

-- 5. Role Privileges & Security Isolation
revoke all on function finance.evaluate_battle_momentum(uuid, numeric) from public, anon;
grant execute on function finance.evaluate_battle_momentum(uuid, numeric) to authenticated, service_role;

revoke all on function finance.get_battle_round_analytics(uuid) from public, anon;
grant execute on function finance.get_battle_round_analytics(uuid) to authenticated, service_role;

revoke all on function finance.evaluate_match_relational(uuid, text) from public, anon, authenticated;
grant execute on function finance.evaluate_match_relational(uuid, text) to service_role;

revoke all on function finance.certify_and_settle_battle(uuid, text) from public, anon, authenticated;
grant execute on function finance.certify_and_settle_battle(uuid, text) to service_role;

commit;
