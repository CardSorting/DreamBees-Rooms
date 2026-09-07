-- Migration 035: Server-Authoritative Automated Match Adjudication & Anti-Tampering Engine
-- Mirroring esports & prediction oracle standards (Valve / Riot / Polymarket):
-- Replaces client-asserted outcomes with database-authoritative ledger evaluation.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Database-Native Autonomous Match Adjudication Procedure
create or replace function finance.adjudicate_battle_automatically(
  p_battle uuid,
  p_force boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_existing_ruling finance.judge_rulings;
  v_votes_a integer := 0;
  v_votes_b integer := 0;
  v_winning_side text;
  v_resolution_type text;
  v_stoppage_time text;
  v_is_tko boolean := false;
  v_delta integer;
  v_total_votes integer;
  v_scorecard jsonb;
  v_settlement jsonb;
begin
  if p_battle is null then
    raise exception 'invalid_battle_id';
  end if;

  -- Strictly require service_role execution: automated backend judge only
  if auth.role() <> 'service_role' then
    raise exception 'unauthorized_judge';
  end if;

  -- Advisory lock on battle ID to prevent concurrent adjudication races
  perform pg_advisory_xact_lock(hashtextextended('judge_match:' || p_battle::text, 0));

  select * into strict v_battle from finance.battles where id = p_battle for update;

  -- Idempotency check: if battle is already settled, return existing ruling
  if v_battle.state = 'settled' then
    select * into v_existing_ruling from finance.judge_rulings
    where battle_id = p_battle order by created_at desc limit 1;

    return jsonb_build_object(
      'success', true,
      'battle_id', p_battle,
      'status', 'already_settled',
      'winning_side', v_existing_ruling.winning_side,
      'resolution_type', v_existing_ruling.resolution_type,
      'official_stoppage_time', v_existing_ruling.official_stoppage_time,
      'settlement_digest', v_existing_ruling.settlement_digest
    );
  end if;

  if v_battle.state not in ('open', 'locked') then
    raise exception 'battle_not_active';
  end if;

  -- Authoritative tally of immutable recorded match actions in ledger
  select
    coalesce(sum(case when target_side = 'A' then greatest(1, points::integer) else 0 end), 0)::integer,
    coalesce(sum(case when target_side = 'B' then greatest(1, points::integer) else 0 end), 0)::integer
  into v_votes_a, v_votes_b
  from finance.match_actions
  where battle_id = p_battle;

  v_delta := abs(v_votes_a - v_votes_b);
  v_total_votes := v_votes_a + v_votes_b;

  -- Check mathematical early TKO condition
  if v_total_votes >= 30 and (
    (v_votes_a::double precision / v_total_votes::double precision) >= 0.75 or
    (v_votes_b::double precision / v_total_votes::double precision) >= 0.75
  ) and v_delta >= 24 then
    v_is_tko := true;
  end if;

  -- Anti-Griefing Guard: Reject premature adjudication if battle is open, deadline has not passed,
  -- and no qualifying early stoppage criteria (TKO) has been met.
  if not p_force and v_battle.state = 'open' and v_battle.closes_at > clock_timestamp() and not v_is_tko then
    raise exception 'premature_adjudication_rejected';
  end if;

  -- Determine authoritative winning side from ledger
  if v_votes_a > v_votes_b then
    v_winning_side := 'A';
  elsif v_votes_b > v_votes_a then
    v_winning_side := 'B';
  else
    v_winning_side := 'TIE';
  end if;

  -- Determine authoritative resolution type
  if v_is_tko then
    v_resolution_type := 'tko';
    v_stoppage_time := 'Stoppage (Technical Knockout)';
  elsif v_delta >= 12 or (v_total_votes > 0 and (greatest(v_votes_a, v_votes_b)::double precision / v_total_votes::double precision) >= 0.58) then
    v_resolution_type := 'unanimous';
    v_stoppage_time := '3:00 / 3:00 (Full Regulation)';
  else
    v_resolution_type := 'split';
    v_stoppage_time := '3:00 / 3:00 (Full Regulation)';
  end if;

  -- Construct standard 10-Point Must 3-member panel scorecards
  v_scorecard := jsonb_build_object(
    'judgeApex', jsonb_build_object(
      'judgeName', 'Apex',
      'specialty', 'Tactical & Technical Lead',
      'scoreA', case when v_winning_side = 'A' then 10 else case when v_delta >= 20 then 8 else 9 end end,
      'scoreB', case when v_winning_side = 'B' then 10 else case when v_delta >= 20 then 8 else 9 end end,
      'winnerSide', v_winning_side,
      'rationale', case when v_winning_side = 'TIE' then 'Deadlocked vote exchange' else 'Superior volume & clash pacing' end
    ),
    'judgeNova', jsonb_build_object(
      'judgeName', 'Nova',
      'specialty', 'Aesthetic Composition & Prompt Fidelity',
      'scoreA', case when v_winning_side = 'A' then 10 else 9 end,
      'scoreB', case when v_winning_side = 'B' then 10 else 9 end,
      'winnerSide', v_winning_side,
      'rationale', 'Aesthetic cohesion and latent fidelity'
    ),
    'judgePulse', jsonb_build_object(
      'judgeName', 'Pulse',
      'specialty', 'Momentum & Reactor Endurance',
      'scoreA', case when v_winning_side = 'A' then 10 else case when v_delta >= 25 then 8 else 9 end end,
      'scoreB', case when v_winning_side = 'B' then 10 else case when v_delta >= 25 then 8 else 9 end end,
      'winnerSide', v_winning_side,
      'rationale', 'Kinetic momentum and stage control'
    )
  );

  -- Authoritatively invoke hardened settlement engine
  v_settlement := finance.judge_settle_match(
    p_battle => p_battle,
    p_winning_side => v_winning_side,
    p_resolution_type => v_resolution_type,
    p_official_stoppage_time => v_stoppage_time,
    p_panel_scorecard => v_scorecard,
    p_ruled_by => 'automated_backend_judge'
  );

  return v_settlement || jsonb_build_object(
    'audit', jsonb_build_object(
      'votes_a', v_votes_a,
      'votes_b', v_votes_b,
      'delta', v_delta,
      'total_actions', (select count(*) from finance.match_actions where battle_id = p_battle)
    )
  );
end $$;

revoke all on function finance.adjudicate_battle_automatically(uuid, boolean) from public, anon, authenticated;
grant execute on function finance.adjudicate_battle_automatically(uuid, boolean) to service_role;

commit;
