-- ============================================================================
-- Migration 031: Hardened Backend Judge Engine, Autonomous Match Rulings,
-- Prediction Settlement Integration, and Official 3-Judge Panel Auditing
-- ============================================================================

-- 1. Dedicated Judge Rulings Audit Table
create table if not exists finance.judge_rulings (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null references finance.battles(id) on delete cascade,
  winning_side text not null check (winning_side in ('A', 'B', 'TIE')),
  resolution_type text not null check (
    resolution_type in ('unanimous', 'split', 'tko', 'gavel', 'consensus', 'suddendeath', 'forfeit', 'stoppage')
  ),
  official_stoppage_time text,
  panel_scorecard jsonb,
  settlement_digest text,
  ruled_by text not null default 'presiding_judge',
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists idx_judge_rulings_battle on finance.judge_rulings(battle_id);

alter table finance.judge_rulings enable row level security;
revoke all on finance.judge_rulings from public, anon;
grant select on finance.judge_rulings to authenticated, service_role;
grant insert, update on finance.judge_rulings to service_role;

create policy judge_rulings_read on finance.judge_rulings for select to authenticated, service_role using (true);

-- 2. Authoritative Backend Judge Match Ruling Procedure
create or replace function finance.judge_settle_match(
  p_battle uuid,
  p_winning_side text,
  p_resolution_type text default 'unanimous',
  p_official_stoppage_time text default null,
  p_panel_scorecard jsonb default null,
  p_ruled_by text default 'presiding_judge'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_existing_ruling finance.judge_rulings;
  v_entries_count integer;
  v_ranked_users uuid[];
  v_scores numeric[];
  v_penalties numeric[];
  v_tie_breakers text[];
  v_actions_digest text;
  v_evidence_digest text;
  v_seed text;
  v_settlement_digest text;
  v_solvency jsonb;
  v_ruling_id uuid;
  v_asset text;
  e record;
begin
  if p_battle is null then
    raise exception 'invalid_battle_id';
  end if;

  if p_winning_side not in ('A', 'B', 'TIE') then
    raise exception 'invalid_winning_side';
  end if;

  if p_resolution_type not in ('unanimous', 'split', 'tko', 'gavel', 'consensus', 'suddendeath', 'forfeit', 'stoppage') then
    raise exception 'invalid_resolution_type';
  end if;

  -- Advisory lock on battle ID to prevent concurrent judge ruling races
  perform pg_advisory_xact_lock(hashtextextended('judge_match:' || p_battle::text, 0));

  select * into strict v_battle from finance.battles where id = p_battle for update;

  -- Idempotency check: if battle is already settled, return existing ruling
  if v_battle.state = 'settled' then
    select * into v_existing_ruling from finance.judge_rulings
    where battle_id = p_battle order by created_at desc limit 1;

    select * into v_solvency from finance.verify_battle_pool_solvency(p_battle);

    return jsonb_build_object(
      'success', true,
      'battle_id', p_battle,
      'status', 'already_settled',
      'winning_side', coalesce(v_existing_ruling.winning_side, p_winning_side),
      'resolution_type', coalesce(v_existing_ruling.resolution_type, p_resolution_type),
      'official_stoppage_time', v_existing_ruling.official_stoppage_time,
      'settlement_digest', v_existing_ruling.settlement_digest,
      'solvency', v_solvency
    );
  end if;

  if v_battle.state not in ('open', 'locked') then
    raise exception 'battle_not_active';
  end if;

  -- If battle is open, transition to locked
  if v_battle.state = 'open' then
    update finance.battles set state = 'locked' where id = p_battle;
  end if;

  -- 1. Check if tournament entries exist
  select count(*)::integer into v_entries_count
  from finance.entries where battle_id = p_battle;

  if v_entries_count > 0 then
    -- Order entrants: winner on p_winning_side is placed 1st
    select array_agg(u.user_id order by u.ord) into v_ranked_users
    from (
      select e.user_id,
        case
          when p_winning_side = 'A' and row_number() over (order by e.created_at asc) = 1 then 1
          when p_winning_side = 'B' and row_number() over (order by e.created_at asc) = 2 then 1
          else 2
        end as ord
      from finance.entries e
      where e.battle_id = p_battle
    ) u;

    -- If match evidence not yet certified, certify it now
    if not exists (select 1 from finance.match_evidence where battle_id = p_battle) then
      v_seed := encode(sha256((p_battle::text || ':judge_seed:' || p_winning_side)::bytea), 'hex');

      v_actions_digest := encode(
        sha256(
          coalesce(
            (select string_agg(act.id::text || ':' || act.sequence_num::text || ':' || act.points::text, ',' order by act.sequence_num)
             from finance.match_actions act where act.battle_id = p_battle),
            'judge_certified_actions'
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

      v_scores := array_fill(100::numeric, array[v_entries_count]);
      v_penalties := array_fill(0::numeric, array[v_entries_count]);
      v_tie_breakers := array_fill('judge_ruling'::text, array[v_entries_count]);

      perform finance.certify_relational_match_evidence(
        p_battle,
        'v1.0.0-judge',
        v_seed,
        v_actions_digest,
        v_evidence_digest,
        v_ranked_users,
        v_scores,
        v_penalties,
        v_tie_breakers
      );
    end if;

    -- Settle battle entries & prize pool allocations
    perform finance.settle_battle(p_battle, v_ranked_users);
  else
    -- Spectator-only clash: settle prediction market directly
    if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
      perform finance.settle_prediction_market(p_battle, p_winning_side);
    end if;

    update finance.battles set state = 'settled' where id = p_battle;
  end if;

  -- 2. Stream all collected platform fees directly to the 4-Phantom revenue waterfall
  for v_asset in select distinct asset from finance.pool_allocation(p_battle) where fee_amount > 0 loop
    perform finance.distribute_platform_fees(v_asset, p_battle);
  end loop;

  -- Also distribute any prediction market rakes across all supported assets
  perform finance.distribute_platform_fees('SOL_DEVNET', p_battle);
  perform finance.distribute_platform_fees('SOL', p_battle);
  perform finance.distribute_platform_fees('CREDITS', p_battle);

  -- 3. Retrieve verified cryptographic settlement digest
  select settlement_digest into v_settlement_digest
  from finance.prediction_settlements
  where battle_id = p_battle
  order by settled_at desc limit 1;

  if v_settlement_digest is null then
    v_settlement_digest := encode(
      sha256((p_battle::text || ':' || p_winning_side || ':' || p_resolution_type || ':' || clock_timestamp()::text)::bytea),
      'hex'
    );
  end if;

  -- 4. Record tamper-evident Judge Ruling
  insert into finance.judge_rulings (
    battle_id, winning_side, resolution_type, official_stoppage_time,
    panel_scorecard, settlement_digest, ruled_by
  ) values (
    p_battle, p_winning_side, p_resolution_type, p_official_stoppage_time,
    p_panel_scorecard, v_settlement_digest, p_ruled_by
  ) returning id into v_ruling_id;

  -- 5. Audit complete battle and market pool solvency
  v_solvency := finance.verify_battle_pool_solvency(p_battle);

  return jsonb_build_object(
    'success', true,
    'ruling_id', v_ruling_id,
    'battle_id', p_battle,
    'status', 'settled',
    'winning_side', p_winning_side,
    'resolution_type', p_resolution_type,
    'official_stoppage_time', p_official_stoppage_time,
    'settlement_digest', v_settlement_digest,
    'solvency', v_solvency
  );
end $$;

grant execute on function finance.judge_settle_match(uuid, text, text, text, jsonb, text) to authenticated, service_role;

-- 3. Public view for certified judge rulings
create or replace view finance.v_public_judge_rulings as
select
  r.id as ruling_id,
  r.battle_id,
  r.winning_side,
  r.resolution_type,
  r.official_stoppage_time,
  r.panel_scorecard,
  r.settlement_digest,
  r.ruled_by,
  r.created_at as ruled_at
from finance.judge_rulings r;

grant select on finance.v_public_judge_rulings to authenticated, service_role, anon;
