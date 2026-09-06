-- ============================================================================
-- Migration 030: Resilient Parimutuel Pools, Direct Waterfall Settlement,
-- Idempotent Winner Claims, and Battle Solvency Manifest Verifier
-- ============================================================================

-- 1. Hardened settle_battle with Immediate Tournament Platform Fee Waterfall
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

  -- Automatically resolve any associated prediction market
  if exists (select 1 from finance.prediction_markets where battle_id = p_battle and status in ('open', 'locked')) then
    select target_side into v_winner_side
    from finance.match_actions
    where battle_id = p_battle and user_id = p_ranked_users[1] and target_side is not null
    order by created_at limit 1;

    if v_winner_side is null then
      select case when e.ord = 1 then 'A' else 'B' end into v_winner_side
      from (
        select user_id, row_number() over (order by created_at asc) as ord
        from finance.entries
        where battle_id = p_battle
      ) e
      where e.user_id = p_ranked_users[1];
    end if;

    perform finance.settle_prediction_market(p_battle, coalesce(v_winner_side, 'A'));
  end if;

  update finance.battles set state = 'settled' where id = p_battle;
  perform finance.assert_battle_funding(p_battle);
end $$;

grant execute on function finance.settle_battle(uuid, uuid[]) to service_role;

-- 2. Enhanced place_prediction_wager with Multi-Wallet Binding and Provenance
drop function if exists finance.place_prediction_wager(uuid, text, bigint, text, text);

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
  v_seq integer;
  v_op_key text;
  v_solana_addr text := null;
  v_user_alias text;
  v_deposit_sig text := null;
begin
  if v_user is null then
    raise exception 'authentication_required';
  end if;

  -- 1. Idempotency Check: return existing wager if previously submitted
  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select id into v_existing_id from finance.prediction_wagers
    where user_id = v_user and battle_id = p_battle and idempotency_key = p_idempotency_key;
    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_side not in ('A', 'B') then
    raise exception 'invalid_prediction_side';
  end if;

  if p_asset not in ('CREDITS', 'SOL_DEVNET', 'SOL') then
    raise exception 'invalid_asset';
  end if;

  -- Strict Bounds & Cryptographic Identity Verification
  if p_asset = 'CREDITS' then
    if p_amount is null or p_amount < 10 or p_amount > 1000000 then
      raise exception 'invalid_wager_amount';
    end if;
    v_solana_addr := finance.get_user_solana_address(v_user);
    v_user_alias := finance.public_user_alias(v_user);
  elsif p_asset in ('SOL_DEVNET', 'SOL') then
    -- Min 10,000,000 lamports (0.01 SOL), Max 100,000,000,000 lamports (100 SOL)
    if p_amount is null or p_amount < 10000000 or p_amount > 100000000000 then
      raise exception 'invalid_wager_amount';
    end if;

    -- Strict Web3 Solana Identity Verification: prefer explicit wallet or fallback to default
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

    -- Link to verified deposit provenance: explicit signature check or latest confirmed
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
  end if;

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

  if not exists (select 1 from finance.battles where id = p_battle and state in ('open', 'locked')) then
    raise exception 'battle_not_active';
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

-- 3. Idempotent Winner Claim Procedure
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

  -- 6. Atomically update wager claim record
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

-- 4. Comprehensive Battle & Market Solvency Verifier
create or replace function finance.verify_battle_pool_solvency(p_battle uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_entries_count integer;
  v_wagers_count integer;
  v_pool_accounts_cleared boolean := true;
  v_market_accounts_cleared boolean := true;
  v_p record;
  v_m record;
  v_bal bigint;
begin
  select * into strict v_battle from finance.battles where id = p_battle;

  select count(*)::integer into v_entries_count
  from finance.entries where battle_id = p_battle;

  select count(*)::integer into v_wagers_count
  from finance.prediction_wagers where battle_id = p_battle;

  -- Check battle entry pools
  for v_p in select pool_account from finance.battle_pools where battle_id = p_battle loop
    select balance into v_bal from finance.accounts where id = v_p.pool_account;
    if v_battle.state = 'settled' and coalesce(v_bal, 0) <> 0 then
      v_pool_accounts_cleared := false;
    end if;
  end loop;

  -- Check prediction market escrows
  for v_m in select account_id from finance.prediction_markets where battle_id = p_battle loop
    select balance into v_bal from finance.accounts where id = v_m.account_id;
    if v_battle.state = 'settled' and coalesce(v_bal, 0) <> 0 then
      v_market_accounts_cleared := false;
    end if;
  end loop;

  return jsonb_build_object(
    'battle_id', p_battle,
    'state', v_battle.state,
    'entries_count', v_entries_count,
    'wagers_count', v_wagers_count,
    'pool_accounts_cleared', v_pool_accounts_cleared,
    'market_accounts_cleared', v_market_accounts_cleared,
    'solvency_verified', (v_pool_accounts_cleared and v_market_accounts_cleared)
  );
end $$;

grant execute on function finance.verify_battle_pool_solvency(uuid) to authenticated, service_role;
