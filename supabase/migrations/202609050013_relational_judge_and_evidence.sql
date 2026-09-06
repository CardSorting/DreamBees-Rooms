-- Migration 013: Relational Judge Configuration, Stored Kinetic Balancer, and Relational Match Outcomes
-- Replaces untyped JSON structures with strictly typed relational tables and PostgreSQL functions.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Relational Judge Configurations table
create table finance.judge_configurations (
  mode text primary key check (mode in ('default', 'standard', 'rapid', 'blitz')),
  liquidity_depth numeric(6,2) not null check (liquidity_depth > 0),
  activation_threshold numeric(4,3) not null check (activation_threshold between 0.50 and 0.95),
  max_damping numeric(4,3) not null check (max_damping between 0.0 and 0.90),
  max_buoyancy numeric(4,3) not null check (max_buoyancy between 0.0 and 2.0),
  kp numeric(5,4) not null check (kp >= 0),
  ki numeric(5,4) not null check (ki >= 0),
  kd numeric(5,4) not null check (kd >= 0),
  climax_window_seconds numeric(4,1) not null check (climax_window_seconds >= 1),
  max_climax_multiplier numeric(4,2) not null check (max_climax_multiplier >= 1.0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

-- Seed defaults for all esports velocity tiers
insert into finance.judge_configurations (
  mode, liquidity_depth, activation_threshold, max_damping, max_buoyancy, kp, ki, kd, climax_window_seconds, max_climax_multiplier
) values
  ('default',  30.0, 0.560, 0.400, 0.650, 0.0400, 0.0050, 0.0800, 4.0, 2.50),
  ('standard', 30.0, 0.560, 0.400, 0.650, 0.0400, 0.0050, 0.0800, 4.0, 2.50),
  ('rapid',    24.0, 0.540, 0.450, 0.700, 0.0500, 0.0060, 0.0900, 3.0, 2.80),
  ('blitz',    18.0, 0.520, 0.500, 0.750, 0.0600, 0.0080, 0.1000, 2.0, 3.00);

-- Guard trigger to prevent deletion of judge configurations
create trigger guard_judge_configurations before delete on finance.judge_configurations
  for each row execute function finance.guard_immutable_evidence();

-- RLS
alter table finance.judge_configurations enable row level security;
revoke all on finance.judge_configurations from public, anon;
grant select on finance.judge_configurations to authenticated, service_role;
create policy judge_configurations_select on finance.judge_configurations for select
  to authenticated, service_role using (true);

-- 2. Strongly Typed Relational Match Outcomes Table (replaces JSON outcomes)
create table finance.match_outcomes (
  battle_id uuid not null references finance.battles(id),
  user_id uuid not null references auth.users(id),
  rank integer not null check (rank > 0),
  score numeric(12, 4) not null,
  penalties numeric(12, 4) not null default 0,
  tie_breaker text not null check (tie_breaker in ('none', 'completion_time', 'fewest_penalties', 'seed_hash')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (battle_id, rank),
  unique (battle_id, user_id)
);

create trigger guard_match_outcomes before update or delete on finance.match_outcomes
  for each row execute function finance.guard_immutable_evidence();

alter table finance.match_outcomes enable row level security;
revoke all on finance.match_outcomes from public, anon;
grant select on finance.match_outcomes to authenticated, service_role;
create policy match_outcomes_select on finance.match_outcomes for select
  to authenticated using (
    exists (select 1 from finance.entries where battle_id = finance.match_outcomes.battle_id and user_id = auth.uid())
  );

-- 3. Stored Procedure: Get Judge Configuration
create or replace function finance.get_judge_config(p_mode text default 'default')
returns table (
  mode text,
  liquidity_depth numeric,
  activation_threshold numeric,
  max_damping numeric,
  max_buoyancy numeric,
  kp numeric,
  ki numeric,
  kd numeric,
  climax_window_seconds numeric,
  max_climax_multiplier numeric
) language sql stable security definer set search_path = '' as $$
  select
    c.mode,
    c.liquidity_depth,
    c.activation_threshold,
    c.max_damping,
    c.max_buoyancy,
    c.kp,
    c.ki,
    c.kd,
    c.climax_window_seconds,
    c.max_climax_multiplier
  from finance.judge_configurations c
  where c.mode = coalesce(p_mode, 'default')
  union all
  select
    c.mode,
    c.liquidity_depth,
    c.activation_threshold,
    c.max_damping,
    c.max_buoyancy,
    c.kp,
    c.ki,
    c.kd,
    c.climax_window_seconds,
    c.max_climax_multiplier
  from finance.judge_configurations c
  where c.mode = 'default' and not exists (
    select 1 from finance.judge_configurations where mode = coalesce(p_mode, 'default')
  )
  limit 1;
$$;

-- 4. Stored Procedure: Authoritative Balanced Micro-Vote Calculator
create or replace function finance.compute_balanced_micro_vote(
  p_votes_a integer,
  p_votes_b integer,
  p_time_left numeric,
  p_total_time numeric default 12,
  p_mode text default 'default'
) returns table (
  target_side text,
  vote_amount integer,
  pool_amount integer,
  is_rage_triggered boolean,
  tension_multiplier numeric
) language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cfg finance.judge_configurations;
  v_delta integer;
  v_abs_delta integer;
  v_exp_diff double precision;
  v_lmsr_prob_a double precision;
  v_lead_ratio double precision;
  v_effective_time_left double precision;
  v_progress double precision;
  v_tension double precision := 1.0;
  v_prob_a double precision := 0.50;
  v_overhead double precision;
  v_pid_force double precision;
  v_norm_force double precision;
  v_jitter double precision;
  v_final_prob_a double precision;
  v_selected text;
  v_amount integer := 1;
  v_is_trailing boolean;
  v_rage boolean := false;
begin
  select * into v_cfg from finance.judge_configurations where mode = coalesce(p_mode, 'default');
  if not found then
    select * into v_cfg from finance.judge_configurations where mode = 'default';
  end if;

  v_delta := p_votes_a - p_votes_b;
  v_abs_delta := abs(v_delta);

  -- LMSR Marginal Probability Curve
  v_exp_diff := greatest(-10.0, least(10.0, (p_votes_b - p_votes_a)::double precision / v_cfg.liquidity_depth::double precision));
  v_lmsr_prob_a := 1.0 / (1.0 + exp(v_exp_diff));
  v_lead_ratio := greatest(v_lmsr_prob_a, 1.0 - v_lmsr_prob_a);

  -- Climax Voltage Tension (Final N seconds)
  v_effective_time_left := greatest(0.0, p_time_left::double precision);
  if v_effective_time_left <= v_cfg.climax_window_seconds::double precision then
    v_progress := (v_cfg.climax_window_seconds::double precision - v_effective_time_left) / v_cfg.climax_window_seconds::double precision;
    v_tension := 1.0 + (v_cfg.max_climax_multiplier::double precision - 1.0) * (v_progress ^ 2);
  end if;

  -- Elastic Restoring Force
  if v_lead_ratio > v_cfg.activation_threshold::double precision then
    v_overhead := (v_lead_ratio - v_cfg.activation_threshold::double precision) / (1.0 - v_cfg.activation_threshold::double precision);
    v_pid_force := (v_cfg.kp::double precision * v_abs_delta::double precision);
    v_norm_force := least(0.35, (v_overhead * 0.25) + (v_pid_force * 0.01));

    if p_votes_a > p_votes_b then
      v_prob_a := greatest(0.20, 0.50 - v_norm_force);
    else
      v_prob_a := least(0.80, 0.50 + v_norm_force);
    end if;
  end if;

  -- Brownian Jitter
  v_jitter := (random() - 0.5) * 0.10;
  v_final_prob_a := greatest(0.15, least(0.85, v_prob_a + v_jitter));

  if random() < v_final_prob_a then
    v_selected := 'A';
  else
    v_selected := 'B';
  end if;

  -- Micro-vote Amount
  if v_tension > 1.8 and random() < 0.35 then
    v_amount := 2;
  end if;

  v_is_trailing := (v_selected = 'A' and p_votes_a < p_votes_b) or (v_selected = 'B' and p_votes_b < p_votes_a);
  v_rage := v_is_trailing and v_abs_delta >= 8 and random() < 0.25;
  if v_rage then
    v_amount := v_amount + 1;
  end if;

  return query select
    v_selected,
    v_amount,
    5 as pool_amount,
    v_rage,
    round(v_tension::numeric, 3);
end $$;

-- 5. Stored Procedure: Manual Tap Power Modulator
create or replace function finance.evaluate_manual_tap_power(
  p_side text,
  p_base_power integer,
  p_votes_a integer,
  p_votes_b integer,
  p_combo_count integer default 1,
  p_mode text default 'default'
) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_cfg finance.judge_configurations;
  v_total integer;
  v_lead_ratio double precision;
  v_leader text;
  v_overhead double precision;
  v_elasticity double precision := 1.0;
  v_combo_scale double precision := 1.0;
begin
  select * into v_cfg from finance.judge_configurations where mode = coalesce(p_mode, 'default');
  if not found then
    select * into v_cfg from finance.judge_configurations where mode = 'default';
  end if;

  v_total := p_votes_a + p_votes_b;
  if v_total = 0 then return p_base_power; end if;

  if p_votes_a > p_votes_b then v_leader := 'A';
  elsif p_votes_b > p_votes_a then v_leader := 'B';
  else v_leader := 'TIE'; end if;

  v_lead_ratio := greatest(p_votes_a, p_votes_b)::double precision / v_total::double precision;

  if v_lead_ratio > v_cfg.activation_threshold::double precision then
    v_overhead := (v_lead_ratio - v_cfg.activation_threshold::double precision) / (1.0 - v_cfg.activation_threshold::double precision);
    if p_side = v_leader then
      v_elasticity := 1.0 - v_cfg.max_damping::double precision * (v_overhead ^ 1.3);
    else
      v_elasticity := 1.0 + v_cfg.max_buoyancy::double precision * (v_overhead ^ 1.1);
    end if;
  end if;

  if p_combo_count > 15 then
    v_combo_scale := 0.70;
  elsif p_combo_count > 10 then
    v_combo_scale := 0.85;
  end if;

  return greatest(1, round((p_base_power::double precision * v_elasticity * v_combo_scale))::integer);
end $$;

-- 6. Stored Procedure: Early TKO Protection Guard
create or replace function finance.check_tko_condition(
  p_votes_a integer,
  p_votes_b integer,
  p_time_left numeric,
  p_total_time numeric default 12
) returns boolean
language sql stable security definer set search_path = '' as $$
  select
    case
      when (p_votes_a + p_votes_b) < 30 then false
      when ((p_total_time - p_time_left) / p_total_time) < 0.70 then false
      when ((p_votes_a::double precision / (p_votes_a + p_votes_b)::double precision) * 100.0 >= 75.0 or
            (p_votes_b::double precision / (p_votes_a + p_votes_b)::double precision) * 100.0 >= 75.0)
           and abs(p_votes_a - p_votes_b) >= 24 then true
      else false
    end;
$$;

-- 7. Stored Procedure: Buzzer Sudden Death Guard
create or replace function finance.check_sudden_death_condition(
  p_votes_a integer,
  p_votes_b integer,
  p_already_sudden_death boolean
) returns boolean
language sql stable security definer set search_path = '' as $$
  select (not p_already_sudden_death) and abs(p_votes_a - p_votes_b) <= 4;
$$;

-- 8. Relational Certification RPC: Certifies match evidence directly to relational tables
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
  v_i integer;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  v_count := coalesce(cardinality(p_ranked_users), 0);
  if v_count = 0 or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
    or v_count <> (select count(*) from finance.entries where battle_id = p_battle)
    or v_count <> (select count(distinct u) from unnest(p_ranked_users) u)
    or v_count <> coalesce(cardinality(p_scores), 0)
    or v_count <> coalesce(cardinality(p_penalties), 0)
    or v_count <> coalesce(cardinality(p_tie_breakers), 0)
    or exists (select 1 from unnest(p_ranked_users) u where not exists (select 1 from finance.entries where battle_id = p_battle and user_id = u))
  then
    raise exception 'invalid_results';
  end if;

  if length(p_evidence_digest) <> 64 or length(p_actions_digest) <> 64 then
    raise exception 'invalid_evidence_digest';
  end if;

  -- Insert into relational finance.match_outcomes table
  for v_i in 1..v_count loop
    insert into finance.match_outcomes (
      battle_id, user_id, rank, score, penalties, tie_breaker, created_at
    ) values (
      p_battle, p_ranked_users[v_i], v_i, p_scores[v_i], p_penalties[v_i], p_tie_breakers[v_i], clock_timestamp()
    );
  end loop;

  -- Maintain legacy table for backwards compatibility
  insert into finance.match_evidence (
    battle_id, rules_version, seed, actions_digest, evidence_digest, ranked_users, outcomes, certified_at
  ) values (
    p_battle, p_rules_version, p_seed, p_actions_digest, p_evidence_digest, p_ranked_users, '[]'::jsonb, clock_timestamp()
  );
end $$;

-- Revoke execute from public/anon/authenticated on operator RPCs
revoke all on function public.certify_relational_match_evidence(uuid, text, text, text, text, uuid[], numeric[], numeric[], text[]) from public, anon, authenticated;
grant execute on function public.certify_relational_match_evidence(uuid, text, text, text, text, uuid[], numeric[], numeric[], text[]) to service_role;

grant usage on schema finance to service_role;
grant execute on function finance.get_judge_config(text) to service_role;
grant execute on function finance.compute_balanced_micro_vote(integer, integer, numeric, numeric, text) to service_role;
grant execute on function finance.evaluate_manual_tap_power(text, integer, integer, integer, integer, text) to service_role;
grant execute on function finance.check_tko_condition(integer, integer, numeric, numeric) to service_role;
grant execute on function finance.check_sudden_death_condition(integer, integer, boolean) to service_role;

commit;
