-- Migration 021: Full Finance Schema Consolidation and Relational Tournament Leaderboard Engine
-- Consolidates all remaining custody, entries, withdrawals, deposits, and awards into schema finance.
-- Introduces relational contender metrics and authoritative battle leaderboard views.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Authoritative Entry, Withdrawal, Deposit, and Credit Operations in schema finance
create or replace function finance.grant_credits(p_user uuid, p_amount bigint, p_reference uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  return finance.post(
    'credit-grant:' || p_reference,
    finance.account('CREDITS', 'clearing', 'issuance'),
    finance.account('CREDITS', 'user', p_user::text, p_user),
    p_amount,
    'credit_grant'
  );
end $$;

create or replace function finance.record_sol_deposit(
  p_signature text,
  p_asset text,
  p_user uuid,
  p_sender text,
  p_treasury text,
  p_amount bigint,
  p_slot bigint
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old finance.solana_deposits;
  v_tx uuid;
  v_config finance.solana_custody;
begin
  if not finance.solana_base58(p_signature, 64) then raise exception 'invalid_deposit'; end if;
  perform pg_advisory_xact_lock(hashtextextended('deposit:' || p_signature, 0));
  select * into v_old from finance.solana_deposits where signature = p_signature;
  if found then
    if (v_old.asset, v_old.user_id, v_old.sender, v_old.treasury, v_old.amount, v_old.slot) is distinct from
      (p_asset, p_user, p_sender, p_treasury, p_amount, p_slot) then raise exception 'deposit_conflict'; end if;
    return v_old.transfer_id;
  end if;
  if p_asset is null or p_asset not in ('SOL', 'SOL_DEVNET') or p_user is null
    or not finance.solana_base58(p_sender, 32) or not finance.solana_base58(p_treasury, 32)
    or p_sender = p_treasury or p_sender = '11111111111111111111111111111111'
    or p_amount is null or p_amount <= 0 or p_amount > 9007199254740991
    or p_slot is null or p_slot <= 0 or p_slot > 9007199254740991 then raise exception 'invalid_deposit'; end if;
  select * into v_config from finance.solana_custody where asset = p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if not v_config.deposits_enabled then raise exception 'deposits_disabled'; end if;
  if p_treasury <> v_config.treasury then raise exception 'treasury_mismatch'; end if;
  perform finance.require_solana_identity(p_user, p_sender);
  v_tx := finance.post('deposit:' || p_signature, finance.account(p_asset, 'clearing', 'onchain'), finance.account(p_asset, 'user', p_user::text, p_user), p_amount, 'deposit');
  insert into finance.solana_deposits(signature, asset, user_id, sender, treasury, amount, slot, transfer_id)
  values(p_signature, p_asset, p_user, p_sender, p_treasury, p_amount, p_slot, v_tx);
  return v_tx;
end $$;

create or replace function finance.enter_battle(p_battle uuid, p_asset text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_battle finance.battles;
  v_pool finance.battle_pools;
  v_old finance.entries;
  v_id uuid;
  v_tx uuid;
  v_admitted_at timestamptz;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  select * into strict v_battle from finance.battles where id = p_battle for update;
  select * into v_old from finance.entries where battle_id = p_battle and user_id = v_user;
  if found then
    if v_old.asset is distinct from p_asset then raise exception 'entry_asset_locked'; end if;
    return v_old.id;
  end if;
  if v_battle.state <> 'open' or clock_timestamp() < v_battle.opens_at or clock_timestamp() >= v_battle.closes_at then
    raise exception 'entry_closed';
  end if;
  if (select count(*) from finance.entries where battle_id = p_battle) >= v_battle.capacity then
    raise exception 'battle_full';
  end if;
  perform 1 from finance.assets where code = p_asset and entry_enabled for share;
  if not found then raise exception 'asset_not_enabled'; end if;
  select * into strict v_pool from finance.battle_pools where battle_id = p_battle and asset = p_asset;
  perform finance.assert_battle_funding(p_battle);
  v_tx := finance.post('entry:' || p_battle || ':' || v_user, finance.account(p_asset, 'user', v_user::text, v_user), v_pool.pool_account, v_pool.entry_amount, 'entry');
  v_admitted_at := clock_timestamp();
  if v_admitted_at < v_battle.opens_at or v_admitted_at >= v_battle.closes_at then raise exception 'entry_closed'; end if;
  insert into finance.entries(battle_id, asset, user_id, amount, transfer_id, created_at)
  values(p_battle, p_asset, v_user, v_pool.entry_amount, v_tx, v_admitted_at) returning id into v_id;
  return v_id;
end $$;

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
  if not exists(select 1 from finance.solana_deposits where user_id = v_user and sender = p_address and asset = p_asset) then
    raise exception 'unverified_wallet';
  end if;
  perform finance.post('reserve:' || p_id, finance.account(p_asset, 'user', v_user::text, v_user), finance.account(p_asset, 'withdrawal', p_id::text), p_amount, 'withdrawal_reserved');
  insert into finance.withdrawals(id, user_id, asset, address, amount, state)
  values(p_id, v_user, p_asset, p_address, p_amount, 'queued');
  return p_id;
end $$;

create or replace function finance.save_leased_sol_withdrawal(p_id uuid, p_token uuid, p_signature text, p_transaction text, p_last_valid_block_height bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v finance.withdrawals;
  c finance.solana_custody;
begin
  v := finance.require_withdrawal_lease(p_id, p_token);
  select * into c from finance.solana_custody where asset = v.asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if v.state = 'queued' and not c.processing_enabled then raise exception 'withdrawal_processing_disabled'; end if;
  perform finance.require_withdrawal_lease(p_id, p_token);
  perform public.save_signed_withdrawal(p_id, p_signature, p_transaction, p_last_valid_block_height);
end $$;

create or replace function finance.confirm_leased_sol_withdrawal(p_id uuid, p_token uuid, p_signature text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform finance.require_withdrawal_lease(p_id, p_token);
  perform public.confirm_sol_withdrawal(p_id, p_signature);
  perform finance.require_withdrawal_lease(p_id, p_token);
end $$;

create or replace function finance.release_sol_withdrawal_claim(p_id uuid, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform finance.require_withdrawal_lease(p_id, p_token);
  update finance.withdrawals set lease_token = null, lease_worker = null, lease_until = null where id = p_id;
end $$;

create or replace function finance.cancel_unsigned_withdrawal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v finance.withdrawals;
begin
  select * into strict v from finance.withdrawals where id = p_id for update;
  if v.state = 'cancelled' then return; end if;
  if v.state <> 'queued' then raise exception 'signed_withdrawal_requires_reconciliation'; end if;
  if v.lease_until > clock_timestamp() then raise exception 'withdrawal_lease_active'; end if;
  perform finance.post('withdrawal-refund:' || p_id, finance.account(v.asset, 'withdrawal', p_id::text), finance.account(v.asset, 'user', v.user_id::text, v.user_id), v.amount, 'withdrawal_refund');
  update finance.withdrawals set state = 'cancelled', lease_token = null, lease_worker = null, lease_until = null where id = p_id;
end $$;

create or replace function finance.fund_battle_bonus(p_battle uuid, p_asset text, p_sponsor uuid, p_amount bigint, p_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_pool uuid;
  v_transfer uuid;
  v_old finance.bonus_funding;
begin
  if p_key is null or p_battle is null or p_asset is null or p_sponsor is null or p_amount is null or p_amount <= 0
    then raise exception 'invalid_bonus_funding'; end if;
  select state into strict v_state from finance.battles where id = p_battle for update;
  perform pg_advisory_xact_lock(hashtextextended('bonus:' || p_key, 0));
  select f.* into v_old from finance.bonus_funding f join finance.transfers t on t.id = f.transfer_id where t.operation_key = 'bonus:' || p_key;
  if found then
    if (v_old.battle_id, v_old.asset, v_old.sponsor_id, v_old.amount) is distinct from (p_battle, p_asset, p_sponsor, p_amount)
      then raise exception 'idempotency_conflict'; end if;
    return;
  end if;
  if v_state <> 'draft' then raise exception 'battle_not_draft'; end if;
  select bonus_account into strict v_pool from finance.battle_pools where battle_id = p_battle and asset = p_asset;
  perform finance.assert_battle_funding(p_battle);
  v_transfer := finance.post('bonus:' || p_key, finance.account(p_asset, 'user', p_sponsor::text, p_sponsor), v_pool, p_amount, 'bonus_funding');
  insert into finance.bonus_funding values(p_battle, p_asset, p_sponsor, p_amount, v_transfer);
end $$;

-- 2. Public Wrappers Delegating to finance.*
create or replace function public.grant_credits(p_user uuid, p_amount bigint, p_reference uuid)
returns uuid language sql security definer set search_path = '' as $$
  select finance.grant_credits(p_user, p_amount, p_reference);
$$;

create or replace function public.record_sol_deposit(
  p_signature text,
  p_asset text,
  p_user uuid,
  p_sender text,
  p_treasury text,
  p_amount bigint,
  p_slot bigint
) returns uuid language sql security definer set search_path = '' as $$
  select finance.record_sol_deposit(p_signature, p_asset, p_user, p_sender, p_treasury, p_amount, p_slot);
$$;

create or replace function public.enter_battle(p_battle uuid, p_asset text) returns uuid
language sql security definer set search_path = '' as $$
  select finance.enter_battle(p_battle, p_asset);
$$;

create or replace function public.request_sol_withdrawal(p_id uuid, p_asset text, p_address text, p_amount bigint)
returns uuid language sql security definer set search_path = '' as $$
  select finance.request_sol_withdrawal(p_id, p_asset, p_address, p_amount);
$$;

create or replace function public.save_leased_sol_withdrawal(p_id uuid, p_token uuid, p_signature text, p_transaction text, p_last_valid_block_height bigint)
returns void language sql security definer set search_path = '' as $$
  select finance.save_leased_sol_withdrawal(p_id, p_token, p_signature, p_transaction, p_last_valid_block_height);
$$;

create or replace function public.confirm_leased_sol_withdrawal(p_id uuid, p_token uuid, p_signature text)
returns void language sql security definer set search_path = '' as $$
  select finance.confirm_leased_sol_withdrawal(p_id, p_token, p_signature);
$$;

create or replace function public.release_sol_withdrawal_claim(p_id uuid, p_token uuid)
returns void language sql security definer set search_path = '' as $$
  select finance.release_sol_withdrawal_claim(p_id, p_token);
$$;

create or replace function public.cancel_unsigned_withdrawal(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  select finance.cancel_unsigned_withdrawal(p_id);
$$;

create or replace function public.fund_battle_bonus(p_battle uuid, p_asset text, p_sponsor uuid, p_amount bigint, p_key uuid)
returns void language sql security definer set search_path = '' as $$
  select finance.fund_battle_bonus(p_battle, p_asset, p_sponsor, p_amount, p_key);
$$;

-- 3. Pure Relational Contender Metrics View & Stored Procedure
create or replace view finance.v_battle_player_metrics as
select
  a.battle_id,
  a.user_id,
  count(*)::bigint as total_actions,
  coalesce(sum(a.points), 0)::numeric as total_points,
  coalesce(sum(a.penalties), 0)::numeric as total_penalties,
  coalesce(sum(a.points) - sum(a.penalties), 0)::numeric as net_score,
  coalesce(max(a.points), 0)::numeric as highest_single_score,
  min(a.server_timestamp)::bigint as first_action_time,
  max(a.server_timestamp)::bigint as last_action_time
from finance.match_actions a
group by a.battle_id, a.user_id;

create or replace function finance.get_battle_player_metrics(p_battle uuid)
returns table (
  user_id uuid,
  total_actions bigint,
  total_points numeric,
  total_penalties numeric,
  net_score numeric,
  highest_single_score numeric,
  first_action_time bigint,
  last_action_time bigint
)
language sql stable security definer set search_path = '' as $$
  select user_id, total_actions, total_points, total_penalties, net_score, highest_single_score, first_action_time, last_action_time
  from finance.v_battle_player_metrics
  where battle_id = p_battle
  order by net_score desc, total_actions desc;
$$;

-- 4. Authoritative Tournament Leaderboard View & Procedure
create or replace view finance.v_battle_leaderboard as
select
  e.battle_id,
  e.user_id,
  e.asset as entry_asset,
  e.amount as entry_amount,
  coalesce(o.rank, rank() over (partition by e.battle_id order by coalesce(m.net_score, 0) desc, e.created_at asc))::integer as rank,
  coalesce(o.score, m.net_score, 0)::numeric as score,
  coalesce(o.penalties, m.total_penalties, 0)::numeric as penalties,
  coalesce(o.tie_breaker, 'none') as tie_breaker,
  coalesce(a.base_amount, 0)::bigint as award_base,
  coalesce(a.bonus_amount, 0)::bigint as award_bonus,
  (b.state = 'settled') as settled
from finance.entries e
join finance.battles b on b.id = e.battle_id
left join finance.match_outcomes o on o.battle_id = e.battle_id and o.user_id = e.user_id
left join finance.v_battle_player_metrics m on m.battle_id = e.battle_id and m.user_id = e.user_id
left join finance.awards a on a.battle_id = e.battle_id and a.user_id = e.user_id;

create or replace function finance.get_battle_leaderboard(p_battle uuid)
returns table (
  rank integer,
  user_id uuid,
  entry_asset text,
  entry_amount bigint,
  score numeric,
  penalties numeric,
  tie_breaker text,
  award_base bigint,
  award_bonus bigint,
  settled boolean
)
language sql stable security definer set search_path = '' as $$
  select rank, user_id, entry_asset, entry_amount, score, penalties, tie_breaker, award_base, award_bonus, settled
  from finance.v_battle_leaderboard
  where battle_id = p_battle
  order by rank asc;
$$;

-- 5. Privileges and Isolation
grant execute on function finance.grant_credits(uuid, bigint, uuid) to service_role;
grant execute on function finance.record_sol_deposit(text, text, uuid, text, text, bigint, bigint) to service_role;
grant execute on function finance.fund_battle_bonus(uuid, text, uuid, bigint, uuid) to service_role;
grant execute on function finance.save_leased_sol_withdrawal(uuid, uuid, text, text, bigint) to service_role;
grant execute on function finance.confirm_leased_sol_withdrawal(uuid, uuid, text) to service_role;
grant execute on function finance.release_sol_withdrawal_claim(uuid, uuid) to service_role;
grant execute on function finance.cancel_unsigned_withdrawal(uuid) to service_role;

grant execute on function finance.enter_battle(uuid, text) to authenticated, service_role;
grant execute on function finance.request_sol_withdrawal(uuid, text, text, bigint) to authenticated, service_role;

grant select on finance.v_battle_player_metrics to authenticated, service_role;
grant execute on function finance.get_battle_player_metrics(uuid) to authenticated, service_role;

grant select on finance.v_battle_leaderboard to authenticated, anon, service_role;
grant execute on function finance.get_battle_leaderboard(uuid) to authenticated, anon, service_role;

-- Public wrappers privilege retention
grant execute on function public.enter_battle(uuid, text) to authenticated;
grant execute on function public.request_sol_withdrawal(uuid, text, text, bigint) to authenticated;
grant execute on function public.grant_credits(uuid, bigint, uuid) to service_role;
grant execute on function public.record_sol_deposit(text, text, uuid, text, text, bigint, bigint) to service_role;
grant execute on function public.fund_battle_bonus(uuid, text, uuid, bigint, uuid) to service_role;
grant execute on function public.save_leased_sol_withdrawal(uuid, uuid, text, text, bigint) to service_role;
grant execute on function public.confirm_leased_sol_withdrawal(uuid, uuid, text) to service_role;
grant execute on function public.release_sol_withdrawal_claim(uuid, uuid) to service_role;
grant execute on function public.cancel_unsigned_withdrawal(uuid) to service_role;

commit;
