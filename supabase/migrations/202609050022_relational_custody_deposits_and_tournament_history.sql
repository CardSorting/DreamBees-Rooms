-- Migration 022: Relational Custody Deposits, Withdrawals, Tournament History, Multi-Asset Treasury Snapshots, and Ledger Diagnostics
-- Extends the pure PostgreSQL relational model with typed deposit & withdrawal history views,
-- user tournament archives, anti-spoofing identity procedures, multi-asset treasury snapshots,
-- and deep ledger discrepancy audit diagnostics.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Pure Relational Solana Deposits View & Procedures
create or replace view finance.v_solana_deposits as
select
  d.signature,
  d.asset,
  d.user_id,
  d.sender,
  d.treasury,
  d.amount,
  d.slot,
  d.transfer_id,
  t.operation_key,
  t.created_at
from finance.solana_deposits d
join finance.transfers t on t.id = d.transfer_id;

create or replace function finance.get_user_deposits_relational(p_user uuid, p_limit integer default 50)
returns table (
  signature text,
  asset text,
  sender text,
  treasury text,
  amount bigint,
  slot bigint,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role'
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and auth.uid() is not null
     and auth.uid() is distinct from p_user
  then
    raise exception 'unauthorized';
  end if;

  return query
  select
    d.signature,
    d.asset,
    d.sender,
    d.treasury,
    d.amount,
    d.slot,
    d.created_at
  from finance.v_solana_deposits d
  where d.user_id = p_user
  order by d.created_at desc, d.slot desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
end $$;

create or replace function finance.my_deposits(p_limit integer default 50)
returns table (
  signature text,
  asset text,
  sender text,
  treasury text,
  amount bigint,
  slot bigint,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select * from finance.get_user_deposits_relational(auth.uid(), p_limit);
$$;

-- 2. Pure Relational User Withdrawals View & Procedures
create or replace view finance.v_user_withdrawals as
select
  w.id,
  w.user_id,
  w.asset,
  w.address,
  w.amount,
  w.state,
  w.signature,
  w.signed_transaction_hash,
  w.created_at
from finance.withdrawals w;

create or replace function finance.get_user_withdrawals_relational(p_user uuid, p_limit integer default 50)
returns table (
  id uuid,
  asset text,
  address text,
  amount bigint,
  state text,
  signature text,
  signed_transaction_hash text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role'
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and auth.uid() is not null
     and auth.uid() is distinct from p_user
  then
    raise exception 'unauthorized';
  end if;

  return query
  select
    w.id,
    w.asset,
    w.address,
    w.amount,
    w.state,
    w.signature,
    w.signed_transaction_hash,
    w.created_at
  from finance.v_user_withdrawals w
  where w.user_id = p_user
  order by w.created_at desc, w.id desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
end $$;

create or replace function finance.my_withdrawals(p_limit integer default 50)
returns table (
  id uuid,
  asset text,
  address text,
  amount bigint,
  state text,
  signature text,
  signed_transaction_hash text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select * from finance.get_user_withdrawals_relational(auth.uid(), p_limit);
$$;

-- 3. Authoritative User Tournament & Placement History
create or replace view finance.v_user_battle_history as
select
  e.user_id,
  e.battle_id,
  b.slug as battle_slug,
  b.title as battle_title,
  b.state as battle_state,
  e.asset as entry_asset,
  e.amount as entry_amount,
  m.rank as placement_rank,
  m.score as match_score,
  m.penalties as match_penalties,
  m.tie_breaker,
  pm.total_actions,
  coalesce(aw.payout, 0)::bigint as payout_amount,
  (b.state = 'settled') as settled,
  e.created_at as entered_at
from finance.entries e
join finance.battles b on b.id = e.battle_id
left join finance.match_outcomes m on m.battle_id = e.battle_id and m.user_id = e.user_id
left join finance.v_battle_player_metrics pm on pm.battle_id = e.battle_id and pm.user_id = e.user_id
left join (
  select battle_id, user_id, sum(base_amount + bonus_amount) as payout
  from finance.awards
  group by battle_id, user_id
) aw on aw.battle_id = e.battle_id and aw.user_id = e.user_id;

create or replace function finance.get_user_battle_history_relational(p_user uuid, p_limit integer default 50)
returns table (
  battle_id uuid,
  battle_slug text,
  battle_title text,
  battle_state text,
  entry_asset text,
  entry_amount bigint,
  placement_rank integer,
  match_score numeric,
  match_penalties numeric,
  tie_breaker text,
  total_actions bigint,
  payout_amount bigint,
  settled boolean,
  entered_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role'
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and auth.uid() is not null
     and auth.uid() is distinct from p_user
  then
    raise exception 'unauthorized';
  end if;

  return query
  select
    h.battle_id,
    h.battle_slug,
    h.battle_title,
    h.battle_state,
    h.entry_asset,
    h.entry_amount,
    h.placement_rank,
    h.match_score,
    h.match_penalties,
    h.tie_breaker,
    h.total_actions,
    h.payout_amount,
    h.settled,
    h.entered_at
  from finance.v_user_battle_history h
  where h.user_id = p_user
  order by h.entered_at desc, h.battle_id desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
end $$;

create or replace function finance.my_battle_history(p_limit integer default 50)
returns table (
  battle_id uuid,
  battle_slug text,
  battle_title text,
  battle_state text,
  entry_asset text,
  entry_amount bigint,
  placement_rank integer,
  match_score numeric,
  match_penalties numeric,
  tie_breaker text,
  total_actions bigint,
  payout_amount bigint,
  settled boolean,
  entered_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select * from finance.get_user_battle_history_relational(auth.uid(), p_limit);
$$;

-- 4. Deep Ledger Discrepancy & Health Diagnostics
create or replace view finance.v_account_discrepancies as
with movements as (
  select debit_account as account_id, -amount::numeric as amount from finance.transfers
  union all
  select credit_account, amount::numeric from finance.transfers
), totals as (
  select account_id, sum(amount) as transfer_sum from movements group by account_id
)
select
  a.id as account_id,
  a.asset,
  a.purpose,
  a.reference,
  a.owner_id,
  a.balance as stored_balance,
  coalesce(t.transfer_sum, 0)::bigint as computed_balance,
  (a.balance - coalesce(t.transfer_sum, 0)::bigint) as discrepancy
from finance.accounts a
left join totals t on t.account_id = a.id
where a.balance <> coalesce(t.transfer_sum, 0);

create or replace function finance.get_account_discrepancies()
returns setof finance.v_account_discrepancies
language sql stable security definer set search_path = '' as $$
  select * from finance.v_account_discrepancies;
$$;

create or replace view finance.v_unbalanced_assets as
select
  asset,
  sum(balance) as net_balance
from finance.accounts
group by asset
having sum(balance) <> 0;

create or replace function finance.get_unbalanced_assets()
returns setof finance.v_unbalanced_assets
language sql stable security definer set search_path = '' as $$
  select * from finance.v_unbalanced_assets;
$$;

-- 5. Multi-Asset Relational Treasury Snapshot View & Procedure
create or replace view finance.v_treasury_snapshots as
select
  c.asset,
  c.genesis_hash,
  c.treasury,
  c.deposits_enabled,
  c.withdrawals_enabled,
  c.processing_enabled,
  coalesce(sum(a.balance) filter (where a.purpose = 'user'), 0)::bigint as available,
  coalesce(sum(a.balance) filter (where a.purpose = 'pool'), 0)::bigint as pools,
  coalesce(sum(a.balance) filter (where a.purpose = 'bonus'), 0)::bigint as bonuses,
  coalesce(sum(a.balance) filter (where a.purpose = 'fees'), 0)::bigint as fees,
  coalesce(sum(a.balance) filter (where a.purpose = 'withdrawal'), 0)::bigint as reserved,
  coalesce(sum(a.balance) filter (where a.purpose <> 'clearing'), 0)::bigint as total_liabilities,
  (select count(*)::bigint from finance.transfers where asset = c.asset) as transfer_count,
  (select count(*)::bigint from finance.withdrawals where asset = c.asset and state = 'queued') as queued_count,
  (select count(*)::bigint from finance.withdrawals where asset = c.asset and state = 'signed') as signed_count,
  (select coalesce(max(slot), 0)::bigint from finance.solana_deposits where asset = c.asset) as deposit_slot,
  (select coalesce(sum(amount), 0)::bigint from finance.withdrawals where asset = c.asset and state in ('queued', 'signed')) as pending_amount
from finance.solana_custody c
left join finance.accounts a on a.asset = c.asset
group by c.asset, c.genesis_hash, c.treasury, c.deposits_enabled, c.withdrawals_enabled, c.processing_enabled;

create or replace function finance.get_all_treasury_snapshots_relational()
returns setof finance.v_treasury_snapshots
language sql stable security definer set search_path = '' as $$
  select * from finance.v_treasury_snapshots order by asset;
$$;

-- 6. Role Privileges & Security Isolation
revoke all on function finance.get_user_deposits_relational(uuid, integer) from public, anon;
grant execute on function finance.get_user_deposits_relational(uuid, integer) to authenticated, service_role;

revoke all on function finance.my_deposits(integer) from public, anon;
grant execute on function finance.my_deposits(integer) to authenticated, service_role;

revoke all on function finance.get_user_withdrawals_relational(uuid, integer) from public, anon;
grant execute on function finance.get_user_withdrawals_relational(uuid, integer) to authenticated, service_role;

revoke all on function finance.my_withdrawals(integer) from public, anon;
grant execute on function finance.my_withdrawals(integer) to authenticated, service_role;

revoke all on function finance.get_user_battle_history_relational(uuid, integer) from public, anon;
grant execute on function finance.get_user_battle_history_relational(uuid, integer) to authenticated, service_role;

revoke all on function finance.my_battle_history(integer) from public, anon;
grant execute on function finance.my_battle_history(integer) to authenticated, service_role;

revoke all on function finance.get_account_discrepancies() from public, anon, authenticated;
grant execute on function finance.get_account_discrepancies() to service_role;

revoke all on function finance.get_unbalanced_assets() from public, anon, authenticated;
grant execute on function finance.get_unbalanced_assets() to service_role;

revoke all on function finance.get_all_treasury_snapshots_relational() from public, anon, authenticated;
grant execute on function finance.get_all_treasury_snapshots_relational() to service_role;

commit;
