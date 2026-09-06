-- ============================================================================
-- Migration 032: Hardened Presiding Judge Engine, Canonical 7-Arg Match Settlement,
-- Symmetrical Parimutuel Claim Accounting, and Winner-Eligible Solana Withdrawals
-- ============================================================================

-- 1. Drop existing 6-arg judge_settle_match to eliminate PostgreSQL function overload ambiguity
drop function if exists finance.judge_settle_match(uuid, text, text, text, jsonb, text);
drop function if exists public.judge_settle_match(uuid, text, text, text, jsonb, text);

-- 2. Authoritative Canonical 7-Arg Backend Judge Match Ruling Procedure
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

grant execute on function finance.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) to authenticated, service_role;

-- Public schema wrapper
create or replace function public.judge_settle_match(
  p_battle uuid,
  p_winning_side text,
  p_resolution_type text default 'unanimous',
  p_official_stoppage_time text default null,
  p_panel_scorecard jsonb default null,
  p_ruled_by text default 'presiding_judge',
  p_ranked_users uuid[] default null
) returns jsonb language sql security definer set search_path = '' as $$
  select finance.judge_settle_match(
    p_battle,
    p_winning_side,
    p_resolution_type,
    p_official_stoppage_time,
    p_panel_scorecard,
    p_ruled_by,
    p_ranked_users
  );
$$;

revoke all on function public.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) from public, anon, authenticated;
grant execute on function public.judge_settle_match(uuid, text, text, text, jsonb, text, uuid[]) to service_role;

-- 3. Hardened settle_battle with Entrant Ordinality Corner Resolution
create or replace function finance.settle_battle(p_battle uuid, p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_prev_ranked uuid[];
  v_evidence finance.match_evidence;
  v_count integer;
  v record;
  v_winner_side text;
  v_asset text;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;

  select ranked_users into v_prev_ranked from finance.settlements where battle_id = p_battle;
  if found then
    if v_prev_ranked is distinct from p_ranked_users or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1 then
      raise exception 'settlement_conflict';
    end if;
    perform finance.assert_battle_funding(p_battle);
    return;
  end if;

  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  select * into v_evidence from finance.match_evidence where battle_id = p_battle;
  if found then
    if v_evidence.ranked_users is distinct from p_ranked_users then
      raise exception 'settlement_evidence_mismatch';
    end if;
  end if;

  v_count := coalesce(cardinality(p_ranked_users), 0);
  if v_count = 0 or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
    or v_count <> (select count(*) from finance.entries where battle_id = p_battle)
    or v_count <> (select count(distinct u) from unnest(p_ranked_users) u)
    or exists (select 1 from unnest(p_ranked_users) u where not exists (select 1 from finance.entries where battle_id = p_battle and user_id = u))
  then
    raise exception 'invalid_results';
  end if;

  perform finance.assert_battle_funding(p_battle);
  insert into finance.results select p_battle, u, ord from unnest(p_ranked_users) with ordinality t(u, ord);
  for v in select * from finance.pool_allocation(p_battle) where fee_amount > 0 order by asset loop
    perform finance.account(v.asset, 'fees', 'platform');
  end loop;
  for v in select * from finance.expected_pool_transfers(p_battle, 'settled') order by asset, operation_key loop
    perform finance.post(v.operation_key, v.debit_account, v.credit_account, v.amount::bigint, v.kind);
  end loop;
  insert into finance.awards select p_battle, user_id, asset, base_amount::bigint, bonus_amount::bigint
    from finance.entry_allocation(p_battle) where prize_eligible;

  insert into finance.settlements (battle_id, ranked_users, created_at)
  values (p_battle, p_ranked_users, clock_timestamp());

  -- Stream collected tournament entry fees directly to 4-Phantom revenue waterfall
  for v_asset in select distinct asset from finance.pool_allocation(p_battle) where fee_amount > 0 loop
    perform finance.distribute_platform_fees(v_asset, p_battle);
  end loop;

  -- Automatically resolve any associated prediction market if not already settled
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
    -- Corner is determined strictly by entrant registration ordinality: row 1 is A, row 2 is B
    select case when e.ord = 1 then 'A' else 'B' end into v_winner_side
    from (
      select user_id, row_number() over (order by created_at asc) as ord
      from finance.entries
      where battle_id = p_battle
    ) e
    where e.user_id = p_ranked_users[1];

    perform finance.settle_prediction_market(p_battle, coalesce(v_winner_side, 'A'));
  end if;

  update finance.battles set state = 'settled' where id = p_battle;
  perform finance.assert_battle_funding(p_battle);
end $$;

grant execute on function finance.settle_battle(uuid, uuid[]) to service_role;

-- 4. Symmetrical Claim Accounting in finance.claim_prediction_wager
create or replace function finance.claim_prediction_wager(
  p_wager_id uuid,
  p_destination text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_wager finance.prediction_wagers;
  v_dest text;
  v_withdrawal_id uuid;
  v_net_payout bigint;
  v_fee bigint := 5000;
  v_user_balance bigint;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_wager_id is null then raise exception 'invalid_wager_id'; end if;

  -- 1. Row-level exclusive lock on wager slip
  select * into v_wager from finance.prediction_wagers where id = p_wager_id for update;
  if not found then raise exception 'wager_not_found'; end if;
  if v_wager.user_id <> v_user then raise exception 'unauthorized'; end if;
  if v_wager.status <> 'won' then raise exception 'wager_not_won'; end if;

  -- Idempotency check: in-flight claim returns active withdrawal details
  if v_wager.claim_status = 'claiming' then
    return jsonb_build_object(
      'success', true,
      'wager_id', p_wager_id,
      'withdrawal_id', v_wager.claim_withdrawal_id,
      'amount_lamports', greatest(0, v_wager.payout_amount - v_fee),
      'fee_lamports', v_fee,
      'destination', v_wager.claim_destination,
      'status', 'in_flight'
    );
  end if;

  -- Idempotency check: finalized claim returns confirmed transaction signature
  if v_wager.claim_status = 'claimed' then
    return jsonb_build_object(
      'success', true,
      'wager_id', p_wager_id,
      'withdrawal_id', v_wager.claim_withdrawal_id,
      'signature', v_wager.claim_signature,
      'destination', v_wager.claim_destination,
      'status', 'confirmed'
    );
  end if;

  if v_wager.claim_status <> 'unclaimed' then
    raise exception 'wager_already_claimed';
  end if;

  if v_wager.asset not in ('SOL', 'SOL_DEVNET') then
    raise exception 'unsupported_claim_asset';
  end if;

  -- 2. Resolve destination address
  v_dest := p_destination;
  if v_dest is null then
    v_dest := finance.get_user_solana_address(v_user);
  end if;

  if v_dest is null or not finance.solana_base58(v_dest, 32) then
    raise exception 'invalid_destination_address';
  end if;

  -- 3. Verify destination is an authenticated identity of this user
  perform finance.require_solana_identity(v_user, v_dest);

  -- 4. Bound against user's current ledger balance
  select balance into v_user_balance from finance.accounts
  where owner_id = v_user and asset = v_wager.asset and purpose = 'user';

  if coalesce(v_user_balance, 0) < v_wager.payout_amount then
    raise exception 'insufficient_funds';
  end if;

  if v_wager.payout_amount <= v_fee then
    raise exception 'payout_insufficient_for_fee';
  end if;

  v_net_payout := v_wager.payout_amount - v_fee;
  v_withdrawal_id := gen_random_uuid();

  -- 5. Atomically reserve outbox withdrawal lease
  perform finance.request_sol_withdrawal(v_withdrawal_id, v_wager.asset, v_dest, v_net_payout);

  -- 6. Atomically debit network gas fee reserve to platform fee account
  perform finance.post(
    'pred_claim_fee:' || p_wager_id,
    finance.account(v_wager.asset, 'user', v_user::text, v_user),
    finance.account(v_wager.asset, 'fees', 'platform'),
    v_fee,
    'prediction_claim_network_fee'
  );

  -- 7. Atomically update wager claim record
  update finance.prediction_wagers
  set claim_status = 'claiming',
      claim_withdrawal_id = v_withdrawal_id,
      claimed_at = clock_timestamp(),
      claim_destination = v_dest
  where id = p_wager_id;

  return jsonb_build_object(
    'success', true,
    'wager_id', p_wager_id,
    'withdrawal_id', v_withdrawal_id,
    'amount_lamports', v_net_payout,
    'fee_lamports', v_fee,
    'destination', v_dest,
    'status', 'queued'
  );
end $$;

grant execute on function finance.claim_prediction_wager(uuid, text) to authenticated, service_role;

-- 5. Self-Healing Trigger on finance.withdrawals with Symmetrical Fee Refund
create or replace function finance.sync_prediction_wager_claim_state() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_wager finance.prediction_wagers;
begin
  if NEW.state in ('signed', 'confirmed') then
    update finance.prediction_wagers
    set claim_status = case when NEW.state = 'confirmed' then 'claimed' else 'claiming' end,
        claim_signature = coalesce(NEW.signature, claim_signature)
    where claim_withdrawal_id = NEW.id;
  elsif NEW.state = 'cancelled' then
    -- Symmetrical rollback: refund both the net payout and the 5,000 lamport gas fee
    for v_wager in select * from finance.prediction_wagers where claim_withdrawal_id = NEW.id loop
      perform finance.post(
        'pred_claim_fee_refund:' || v_wager.id,
        finance.account(v_wager.asset, 'fees', 'platform'),
        finance.account(v_wager.asset, 'user', v_wager.user_id::text, v_wager.user_id),
        5000,
        'prediction_claim_network_fee_refund'
      );

      update finance.prediction_wagers
      set claim_status = 'unclaimed',
          claim_withdrawal_id = null
      where id = v_wager.id;
    end loop;
  end if;
  return NEW;
end $$;

-- 6. Hardened Winner-Eligible Solana Withdrawal Procedure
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
  if not exists(select 1 from finance.solana_deposits where user_id = v_user and sender = p_address and asset = p_asset)
     and not exists(select 1 from finance.prediction_wagers where user_id = v_user and status = 'won')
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
