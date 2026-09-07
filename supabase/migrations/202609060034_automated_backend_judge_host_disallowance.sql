-- Migration 034: Automated Backend Judge & Disallowance of Host Judging
-- Enforces that match judging is strictly automated in the backend.
-- The host is NOT the judge. Only service_role is authorized to execute settlements.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create or replace function finance.judge_settle_match(
  p_battle uuid,
  p_winning_side text,
  p_resolution_type text default 'unanimous',
  p_official_stoppage_time text default null,
  p_panel_scorecard jsonb default null,
  p_ruled_by text default 'automated_backend_judge',
  p_ranked_users uuid[] default null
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
  v_caller uuid := auth.uid();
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

  -- 1. Automated Backend Judge Enforcement:
  -- The host is NOT the judge. Judging is strictly automated in the backend.
  -- Only service_role is authorized to execute official match settlements.
  if auth.role() <> 'service_role' then
    raise exception 'unauthorized_judge';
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

  -- If battle is open, transition to locked (and lock prediction markets)
  if v_battle.state = 'open' then
    update finance.battles set state = 'locked' where id = p_battle;
    update finance.prediction_markets set status = 'locked' where battle_id = p_battle and status = 'open';
  end if;

  -- Check if tournament entries exist
  select count(*)::integer into v_entries_count
  from finance.entries where battle_id = p_battle;

  if p_winning_side = 'TIE' then
    -- Tie outcome triggers 100% refund safeguard
    if v_entries_count > 0 then
      perform finance.cancel_battle(p_battle);
    else
      update finance.battles set state = 'settled' where id = p_battle;
    end if;

    if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
      perform finance.settle_prediction_market(p_battle, 'TIE');
    end if;
  else
    -- Authoritatively settle prediction markets FIRST with the Judge's ruling
    if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
      perform finance.settle_prediction_market(p_battle, p_winning_side);
    end if;

    if v_entries_count > 0 then
      -- Order entrants or use explicitly provided ranked_users
      if p_ranked_users is not null and cardinality(p_ranked_users) = v_entries_count then
        v_ranked_users := p_ranked_users;
      else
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
      end if;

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
      -- Pure spectator clash: battle state marks settled directly
      update finance.battles set state = 'settled' where id = p_battle;
    end if;
  end if;

  -- 3. Stream all collected platform fees directly to the 4-Phantom revenue waterfall
  for v_asset in select distinct asset from finance.pool_allocation(p_battle) where fee_amount > 0 loop
    perform finance.distribute_platform_fees(v_asset, p_battle);
  end loop;

  perform finance.distribute_platform_fees('SOL_DEVNET', p_battle);
  perform finance.distribute_platform_fees('SOL', p_battle);
  perform finance.distribute_platform_fees('CREDITS', p_battle);

  -- 4. Retrieve verified cryptographic settlement digest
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

  -- 5. Record tamper-evident Judge Ruling
  insert into finance.judge_rulings (
    battle_id, winning_side, resolution_type, official_stoppage_time,
    panel_scorecard, settlement_digest, ruled_by
  ) values (
    p_battle, p_winning_side, p_resolution_type, p_official_stoppage_time,
    p_panel_scorecard, v_settlement_digest, p_ruled_by
  ) returning id into v_ruling_id;

  -- 6. Hard-Stop Solvency Assertion:
  -- Verify both tournament entry pools and prediction escrows cleared to exactly 0
  v_solvency := finance.verify_battle_pool_solvency(p_battle);

  if not coalesce((v_solvency->>'solvency_verified')::boolean, false) then
    raise exception 'battle_pool_solvency_failed';
  end if;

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

revoke all on function finance.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) from public, anon, authenticated;
grant execute on function finance.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) to service_role;

commit;
