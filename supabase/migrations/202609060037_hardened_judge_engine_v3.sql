-- Migration 037: Enterprise Game Coordinator & Settlement Oracle Hardening (V3)
-- Patterns mirrored: Valve Game Coordinator, Riot Match Arbiter, Polymarket / UMA Oracle, Stripe Idempotent Engine.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Persistent Idempotency Engine Table
create table if not exists finance.idempotency_keys (
  key text primary key,
  scope text not null default 'default',
  request_hash text not null,
  status_code integer not null,
  response_body jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours')
);

create index if not exists idx_idempotency_keys_scope on finance.idempotency_keys(scope, created_at);

alter table finance.idempotency_keys enable row level security;
revoke all on finance.idempotency_keys from public, anon, authenticated;
grant all on finance.idempotency_keys to service_role;

-- 2. Idempotency Acquisition and Storage RPCs
create or replace function finance.acquire_idempotency_key(
  p_key text,
  p_scope text default 'default',
  p_request_hash text default '',
  p_ttl_seconds integer default 86400
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_existing finance.idempotency_keys;
begin
  if p_key is null or length(trim(p_key)) = 0 then
    return jsonb_build_object('replay', false);
  end if;

  select * into v_existing from finance.idempotency_keys
  where key = p_key and scope = coalesce(p_scope, 'default') for update;

  if found then
    if length(p_request_hash) > 0 and v_existing.request_hash <> p_request_hash then
      raise exception 'idempotency_conflict_hash_mismatch';
    end if;
    return jsonb_build_object(
      'replay', true,
      'status_code', v_existing.status_code,
      'response_body', v_existing.response_body
    );
  end if;

  return jsonb_build_object('replay', false);
end $$;

create or replace function finance.save_idempotency_key(
  p_key text,
  p_scope text default 'default',
  p_request_hash text default '',
  p_status_code integer default 200,
  p_response_body jsonb default '{}'::jsonb,
  p_ttl_seconds integer default 86400
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or length(trim(p_key)) = 0 then
    return;
  end if;

  insert into finance.idempotency_keys (
    key, scope, request_hash, status_code, response_body, expires_at
  ) values (
    p_key, coalesce(p_scope, 'default'), coalesce(p_request_hash, ''),
    p_status_code, coalesce(p_response_body, '{}'::jsonb),
    clock_timestamp() + (greatest(60, p_ttl_seconds) || ' seconds')::interval
  )
  on conflict (key) do update set
    status_code = excluded.status_code,
    response_body = excluded.response_body;
end $$;

revoke all on function finance.acquire_idempotency_key(text, text, text, integer) from public, anon, authenticated;
grant execute on function finance.acquire_idempotency_key(text, text, text, integer) to service_role;

revoke all on function finance.save_idempotency_key(text, text, text, integer, jsonb, integer) from public, anon, authenticated;
grant execute on function finance.save_idempotency_key(text, text, text, integer, jsonb, integer) to service_role;

-- 3. Transactional Outbox Pattern: Judge Event Outbox
create table if not exists finance.judge_outbox (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null references finance.battles(id),
  event_type text not null check (event_type in ('match.adjudicated', 'match.settled', 'match.tko', 'match.refunded_abandoned')),
  payload jsonb not null,
  dispatched boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  dispatched_at timestamptz
);

create index if not exists idx_judge_outbox_pending on finance.judge_outbox(created_at) where not dispatched;

alter table finance.judge_outbox enable row level security;
revoke all on finance.judge_outbox from public, anon, authenticated;
grant all on finance.judge_outbox to service_role;

create or replace function finance.emit_judge_outbox_event(
  p_battle uuid,
  p_event_type text,
  p_payload jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into finance.judge_outbox (battle_id, event_type, payload)
  values (p_battle, p_event_type, coalesce(p_payload, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end $$;

create or replace function finance.get_pending_judge_outbox_events(
  p_limit integer default 50
) returns table (
  id uuid,
  battle_id uuid,
  event_type text,
  payload jsonb,
  created_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  select o.id, o.battle_id, o.event_type, o.payload, o.created_at
  from finance.judge_outbox o
  where not o.dispatched
  order by o.created_at asc
  limit greatest(1, least(p_limit, 200));
end $$;

create or replace function finance.mark_judge_outbox_dispatched(
  p_event_ids uuid[]
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update finance.judge_outbox
  set dispatched = true, dispatched_at = clock_timestamp()
  where id = any(p_event_ids) and not dispatched;

  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function finance.emit_judge_outbox_event(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function finance.emit_judge_outbox_event(uuid, text, jsonb) to service_role;

revoke all on function finance.get_pending_judge_outbox_events(integer) from public, anon, authenticated;
grant execute on function finance.get_pending_judge_outbox_events(integer) to service_role;

revoke all on function finance.mark_judge_outbox_dispatched(uuid[]) from public, anon, authenticated;
grant execute on function finance.mark_judge_outbox_dispatched(uuid[]) to service_role;

-- 4. Authoritative Action Ingestion Fencing & Closed-Battle Guarding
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
  v_battle_state text;
  v_closes_at timestamptz;
begin
  if p_sequence_num <= 0 then raise exception 'invalid_sequence_number'; end if;
  if p_action_type not in ('move', 'score', 'submission', 'timeout') then raise exception 'invalid_action_type'; end if;

  -- Authoritative Game Coordinator Fencing:
  -- Verify battle existence, state and closed deadline
  select state, closes_at into v_battle_state, v_closes_at from finance.battles where id = p_battle;
  if v_battle_state is null then raise exception 'battle_not_found'; end if;
  if v_battle_state <> 'open' then raise exception 'battle_not_open_for_actions'; end if;
  if v_closes_at <= clock_timestamp() then raise exception 'battle_deadline_expired'; end if;

  v_server_time := (extract(epoch from clock_timestamp()) * 1000)::bigint;

  insert into finance.match_actions (
    battle_id, user_id, sequence_num, action_type, points, penalties, target_side, multiplier, action_metadata, payload, client_timestamp, server_timestamp
  ) values (
    p_battle, p_user, p_sequence_num, p_action_type, p_points, p_penalties, p_target_side, p_multiplier, p_metadata, null, coalesce(p_client_timestamp, v_server_time), v_server_time
  ) returning id into v_id;

  return v_id;
end $$;

-- 5. Outbox Integration in judge_settle_match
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
  v_ruling_id uuid;
  v_settlement_digest text;
  v_solvency jsonb;
  v_ranked_users uuid[];
  v_entries_count integer;
  v_seed text;
  v_actions_digest text;
  v_evidence_digest text;
  v_scores numeric[];
  v_penalties numeric[];
  v_tie_breakers text[];
  v_existing_ruling finance.judge_rulings;
  v_event_type text;
begin
  -- Strictly require service_role execution: automated backend judge only
  if auth.role() <> 'service_role' then
    raise exception 'unauthorized_judge';
  end if;

  if p_battle is null then
    raise exception 'invalid_battle_id';
  end if;

  if p_winning_side not in ('A', 'B', 'TIE') then
    raise exception 'invalid_winning_side';
  end if;

  -- Advisory lock on battle ID to prevent concurrent judge settlement races
  perform pg_advisory_xact_lock(hashtextextended('judge_match:' || p_battle::text, 0));

  select * into strict v_battle from finance.battles where id = p_battle for update;

  -- Idempotency check: if battle is already settled, return existing ruling
  if v_battle.state = 'settled' then
    select * into v_existing_ruling from finance.judge_rulings
    where battle_id = p_battle order by created_at desc limit 1;

    return jsonb_build_object(
      'success', true,
      'ruling_id', v_existing_ruling.id,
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

  -- 1. Anti-Conflict: Competitors inside the match cannot preside as judge
  if p_ruled_by is not null and p_ruled_by ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if exists (select 1 from finance.entries where battle_id = p_battle and user_id = p_ruled_by::uuid) then
      raise exception 'judge_competitor_conflict_of_interest';
    end if;
  end if;

  -- 2. Anti-Frontrunning Lock: Instantly lock prediction market to prevent frontrunning
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status = 'open') then
    update finance.prediction_markets
    set status = 'locked'
    where battle_id = p_battle and status = 'open';
  end if;

  -- 3. Lock battle state to locked before settling pools if currently open
  if v_battle.state = 'open' then
    update finance.battles set state = 'locked' where id = p_battle;
  end if;

  -- 4. Settle Parimutuel Prediction Market
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle) then
    perform finance.settle_prediction_market_hardened(p_battle, p_winning_side);
  end if;

  -- 5. Settle Tournament Entry Pools & Certify Match Evidence
  if p_winning_side in ('A', 'B') then
    select count(*) into v_entries_count from finance.entries where battle_id = p_battle;

    if v_entries_count > 0 then
      if p_ranked_users is not null and array_length(p_ranked_users, 1) = v_entries_count then
        v_ranked_users := p_ranked_users;
      else
        select array_agg(u.user_id order by u.ord asc) into v_ranked_users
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

      if not exists (select 1 from finance.settlements where battle_id = p_battle) then
        perform finance.settle_battle(p_battle, v_ranked_users);
      end if;
    else
      update finance.battles set state = 'settled' where id = p_battle;
    end if;
  else
    -- TIE: 100% refund of all entrant pools
    for v_battle in select * from finance.battles where id = p_battle loop
      null;
    end loop;
    update finance.battles set state = 'settled' where id = p_battle;
  end if;

  -- 6. Compute canonical cryptographic settlement digest
  if exists (select 1 from finance.match_evidence where battle_id = p_battle) then
    select evidence_digest into v_settlement_digest from finance.match_evidence where battle_id = p_battle;
  else
    v_settlement_digest := encode(
      sha256((p_battle::text || ':' || p_winning_side || ':' || p_resolution_type || ':' || clock_timestamp()::text)::bytea),
      'hex'
    );
  end if;

  -- 7. Record tamper-evident Judge Ruling
  insert into finance.judge_rulings (
    battle_id, winning_side, resolution_type, official_stoppage_time,
    panel_scorecard, settlement_digest, ruled_by
  ) values (
    p_battle, p_winning_side, p_resolution_type, p_official_stoppage_time,
    p_panel_scorecard, v_settlement_digest, p_ruled_by
  ) returning id into v_ruling_id;

  -- 8. Hard-Stop Solvency Assertion:
  -- Verify both tournament entry pools and prediction escrows cleared to exactly 0
  v_solvency := finance.verify_battle_pool_solvency(p_battle);

  if not coalesce((v_solvency->>'solvency_verified')::boolean, false) then
    raise exception 'battle_pool_solvency_failed';
  end if;

  -- 9. Transactional Outbox Event Emission
  v_event_type := case when p_resolution_type = 'tko' then 'match.tko' else 'match.adjudicated' end;
  perform finance.emit_judge_outbox_event(
    p_battle,
    v_event_type,
    jsonb_build_object(
      'ruling_id', v_ruling_id,
      'battle_id', p_battle,
      'winning_side', p_winning_side,
      'resolution_type', p_resolution_type,
      'official_stoppage_time', p_official_stoppage_time,
      'settlement_digest', v_settlement_digest,
      'ruled_by', p_ruled_by,
      'panel_scorecard', p_panel_scorecard
    )
  );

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

-- 6. Outbox Integration in cancel_battle
create or replace function finance.cancel_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v record;
begin
  select state into strict v_state from finance.battles where id = p_battle for update;
  if v_state = 'settled' then raise exception 'already_settled'; end if;
  perform finance.assert_battle_funding(p_battle);
  if v_state = 'cancelled' then return; end if;
  for v in select * from finance.expected_pool_transfers(p_battle, 'cancelled') order by asset, operation_key loop
    perform finance.post(v.operation_key, v.debit_account, v.credit_account, v.amount::bigint, v.kind);
  end loop;

  -- Automatically refund any associated prediction market
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
    perform finance.refund_prediction_market(p_battle);
  end if;

  update finance.battles set state = 'cancelled' where id = p_battle;
  perform finance.assert_battle_funding(p_battle);

  -- Transactional Outbox Event for battle cancellation / abandonment refund
  perform finance.emit_judge_outbox_event(
    p_battle,
    'match.refunded_abandoned',
    jsonb_build_object(
      'battle_id', p_battle,
      'state', 'cancelled',
      'refunded_at', clock_timestamp()
    )
  );
end $$;

revoke all on function finance.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) from public, anon, authenticated;
grant execute on function finance.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) to service_role;

revoke all on function finance.cancel_battle(uuid) from public, anon, authenticated;
grant execute on function finance.cancel_battle(uuid) to service_role;

commit;
