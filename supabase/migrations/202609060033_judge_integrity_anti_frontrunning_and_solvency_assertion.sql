-- ============================================================================
-- Migration 033: Referee Integrity & Conflict of Interest Protection,
-- Anti-Frontrunning Market Locks, Hard-Stop Solvency Assertions,
-- and Refunded Stake Solana Withdrawal Rights
-- ============================================================================

-- 1. Upgraded finance.lock_battle: Atomically locks admissions & prediction markets
create or replace function finance.lock_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_battle is null then raise exception 'invalid_battle_id'; end if;

  perform pg_advisory_xact_lock(hashtextextended('battle:' || p_battle::text, 0));

  update finance.battles
  set state = 'locked'
  where id = p_battle and state = 'open';

  if not found then raise exception 'battle_not_open'; end if;

  -- Atomically lock all open prediction markets for this battle to prevent front-running
  update finance.prediction_markets
  set status = 'locked'
  where battle_id = p_battle and status = 'open';
end $$;

grant execute on function finance.lock_battle(uuid) to service_role;

create or replace function public.lock_battle(p_battle uuid) returns void
language sql security definer set search_path = '' as $$
  select finance.lock_battle(p_battle);
$$;

grant execute on function public.lock_battle(uuid) to service_role;

-- 2. Upgraded finance.place_prediction_wager: Strictly Enforce Battle Open State
create or replace function finance.place_prediction_wager(
  p_battle uuid,
  p_side text,
  p_amount bigint,
  p_asset text default 'CREDITS',
  p_idempotency_key text default null,
  p_solana_address text default null,
  p_deposit_signature text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_existing_id uuid;
  v_market finance.prediction_markets;
  v_user_account uuid;
  v_wager_id uuid;
  v_transfer_id uuid;
  v_total bigint;
  v_side_pool bigint;
  v_odds numeric(6, 2);
  v_influence integer;
  v_op_key text;
  v_seq integer;
  v_solana_addr text := null;
  v_user_alias text;
  v_deposit_sig text := null;
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;

  if p_battle is null or p_side not in ('A', 'B') or p_amount is null or p_amount <= 0 then
    raise exception 'invalid_wager_parameters';
  end if;

  if p_asset not in ('CREDITS', 'SOL_DEVNET', 'SOL') then
    raise exception 'unsupported_asset';
  end if;

  -- Anti-Frontrunning: Battle must be strictly OPEN (not locked, settled, or cancelled)
  if not exists (select 1 from finance.battles where id = p_battle and state = 'open') then
    raise exception 'battle_not_open';
  end if;

  -- Idempotency protection
  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select id into v_existing_id
    from finance.prediction_wagers
    where battle_id = p_battle and user_id = v_user and idempotency_key = trim(p_idempotency_key);

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  -- Web3 Identity Verification
  if p_asset in ('SOL', 'SOL_DEVNET') then
    if p_solana_address is not null and length(trim(p_solana_address)) > 0 then
      v_solana_addr := trim(p_solana_address);
      perform finance.require_solana_identity(v_user, v_solana_addr);
    else
      v_solana_addr := finance.get_user_solana_address(v_user);
      if v_solana_addr is null then
        raise exception 'unverified_wallet';
      end if;
      perform finance.require_solana_identity(v_user, v_solana_addr);
    end if;

    v_user_alias := finance.public_user_alias(v_user);

    -- Link deposit provenance
    if p_deposit_signature is not null and length(trim(p_deposit_signature)) > 0 then
      select signature into v_deposit_sig
      from finance.solana_deposits
      where user_id = v_user and asset = p_asset and signature = trim(p_deposit_signature);
    end if;

    if v_deposit_sig is null then
      select signature into v_deposit_sig
      from finance.solana_deposits
      where user_id = v_user and asset = p_asset
      order by slot desc, created_at desc
      limit 1;
    end if;
  else
    v_user_alias := finance.public_user_alias(v_user);
  end if;

  -- Lock prediction market row
  select * into v_market from finance.prediction_markets
  where battle_id = p_battle and asset = p_asset for update;

  if not found then
    perform finance.open_prediction_market(p_battle, p_asset);
    select * into strict v_market from finance.prediction_markets
    where battle_id = p_battle and asset = p_asset for update;
  end if;

  if v_market.status <> 'open' then
    raise exception 'prediction_market_not_open';
  end if;

  v_user_account := finance.account(p_asset, 'user', v_user::text, v_user);

  v_total := v_market.total_staked + p_amount;
  v_side_pool := (case when p_side = 'A' then v_market.staked_a else v_market.staked_b end) + p_amount;
  v_odds := finance.calculate_parimutuel_odds(v_total, v_side_pool);
  v_influence := finance.calculate_quadratic_influence(p_amount);

  v_wager_id := gen_random_uuid();
  v_op_key := 'pred_wager:' || p_battle || ':' || v_wager_id;

  -- Atomic ledger transfer: user -> prediction escrow
  v_transfer_id := finance.post(v_op_key, v_user_account, v_market.account_id, p_amount, 'prediction_wager');

  insert into finance.prediction_wagers (
    id, battle_id, user_id, asset, target_side, amount,
    locked_odds, quadratic_influence, wager_transfer_id, status, idempotency_key,
    claim_status, solana_address, user_alias, deposit_signature
  ) values (
    v_wager_id, p_battle, v_user, p_asset, p_side, p_amount,
    v_odds, v_influence, v_transfer_id, 'active', p_idempotency_key,
    'unclaimed', v_solana_addr, v_user_alias, v_deposit_sig
  );

  update finance.prediction_markets
  set total_staked = total_staked + p_amount,
      staked_a = staked_a + (case when p_side = 'A' then p_amount else 0 end),
      staked_b = staked_b + (case when p_side = 'B' then p_amount else 0 end)
  where battle_id = p_battle and asset = p_asset;

  -- Record spectator crowd action
  select coalesce(max(sequence_num), 0) + 1 into v_seq
  from finance.match_actions where battle_id = p_battle and user_id = v_user;

  insert into finance.match_actions (
    battle_id, user_id, sequence_num, action_type, points, penalties,
    target_side, multiplier, action_metadata, client_timestamp, server_timestamp
  ) values (
    p_battle, v_user, v_seq, 'score', v_influence, 0,
    p_side, 1.0, 'spectator_prediction',
    (extract(epoch from clock_timestamp()) * 1000)::bigint,
    (extract(epoch from clock_timestamp()) * 1000)::bigint
  );

  perform finance.assert_prediction_funding(p_battle);
  return v_wager_id;
end $$;

grant execute on function finance.place_prediction_wager(uuid, text, bigint, text, text, text, text) to authenticated, service_role;

-- 3. Hardened finance.judge_settle_match with Conflict of Interest & Hard-Stop Solvency Assertion
create or replace function finance.judge_settle_match(
  p_battle uuid,
  p_winning_side text,
  p_resolution_type text default 'unanimous',
  p_official_stoppage_time text default null,
  p_panel_scorecard jsonb default null,
  p_ruled_by text default 'presiding_judge',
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

  -- Advisory lock on battle ID to prevent concurrent judge ruling races
  perform pg_advisory_xact_lock(hashtextextended('judge_match:' || p_battle::text, 0));

  select * into strict v_battle from finance.battles where id = p_battle for update;

  -- 1. Conflict-of-Interest Protection:
  -- A competitor inside the ring cannot preside as judge over their own match
  if v_caller is not null and exists (
    select 1 from finance.entries where battle_id = p_battle and user_id = v_caller
  ) then
    raise exception 'judge_competitor_conflict_of_interest';
  end if;

  -- 2. Host / Arbiter Authorization Check:
  -- If battle has an explicit creator/host, only the creator or service_role can submit rulings
  if v_battle.creator_id is not null and v_caller is not null
     and v_caller <> v_battle.creator_id and auth.role() <> 'service_role'
  then
    raise exception 'unauthorized_judge';
  end if;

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

grant execute on function finance.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) to authenticated, service_role;

-- 4. Upgraded finance.request_sol_withdrawal: Permit Refunded Stake Withdrawals
create or replace function finance.request_sol_withdrawal(p_id uuid, p_asset text, p_address text, p_amount bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old finance.withdrawals;
  v_config finance.solana_custody;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_id is null or p_asset is null or p_asset not in ('SOL', 'SOL_DEVNET') or not finance.solana_base58(p_address, 32)
    or p_amount is null or p_amount <= 0 then raise exception 'invalid_withdrawal'; end if;
  perform pg_advisory_xact_lock(hashtextextended('withdrawal:' || p_id, 0));
  select * into v_old from finance.withdrawals where id = p_id;
  if found then
    if (v_old.user_id, v_old.asset, v_old.address, v_old.amount) is distinct from (v_user, p_asset, p_address, p_amount)
      then raise exception 'idempotency_conflict'; end if;
    return p_id;
  end if;
  select * into v_config from finance.solana_custody where asset = p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if not v_config.withdrawals_enabled then raise exception 'withdrawals_disabled'; end if;
  if p_address = v_config.treasury then raise exception 'unverified_wallet'; end if;
  perform finance.require_solana_identity(v_user, p_address);

  -- Allow withdrawals for deposited users, verified prediction winners, and refunded bettors
  if not exists(select 1 from finance.solana_deposits where user_id = v_user and sender = p_address and asset = p_asset)
     and not exists(select 1 from finance.prediction_wagers where user_id = v_user and status in ('won', 'refunded'))
     and not exists(select 1 from finance.awards where user_id = v_user and asset = p_asset)
  then
    raise exception 'unverified_wallet';
  end if;

  perform finance.post('reserve:' || p_id, finance.account(p_asset, 'user', v_user::text, v_user), finance.account(p_asset, 'withdrawal', p_id::text), p_amount, 'withdrawal_reserved');
  insert into finance.withdrawals(id, user_id, asset, address, amount, state)
  values(p_id, v_user, p_asset, p_address, p_amount, 'queued');
  return p_id;
end $$;

grant execute on function finance.request_sol_withdrawal(uuid, text, text, bigint) to authenticated, service_role;
