-- Migration 015: Relational Catalog, Wallet Receipts Engine, and Relational Ledger
-- Migrates catalog queries, wallet receipts, reconciliation metrics, and custody snapshots to pure relational SQL.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Helper Function: Constructor for finance.battle_pool_spec
create or replace function finance.make_pool_spec(
  p_asset text,
  p_entry_amount bigint,
  p_fee_bps integer default 0,
  p_prize_bps integer[] default array[10000]
) returns finance.battle_pool_spec
language sql immutable security definer set search_path = '' as $$
  select row(p_asset, p_entry_amount, p_fee_bps, p_prize_bps)::finance.battle_pool_spec;
$$;

-- 2. Relational Battle Catalog Views and Composite Types
create type finance.relational_pool_summary as (
  asset text,
  entry_amount bigint,
  fee_bps integer,
  prize_bps integer[],
  pool bigint,
  bonus bigint,
  enabled boolean
);

create or replace view finance.v_active_battle_pools as
select
  p.battle_id,
  p.asset,
  p.entry_amount,
  p.fee_bps,
  p.prize_bps,
  coalesce(a.balance, 0)::bigint as pool,
  coalesce(s.balance, 0)::bigint as bonus,
  t.entry_enabled as enabled
from finance.battle_pools p
join finance.accounts a on a.id = p.pool_account
join finance.accounts s on s.id = p.bonus_account
join finance.assets t on t.code = p.asset;

create or replace view finance.v_active_battles as
select
  b.id,
  b.slug,
  b.title,
  b.state,
  b.capacity,
  b.opens_at,
  b.closes_at,
  (select count(*)::bigint from finance.entries e where e.battle_id = b.id) as entrants
from finance.battles b
where b.state in ('open', 'locked');

create or replace function finance.get_battle_catalog_relational(p_user uuid default null)
returns table (
  id uuid,
  slug text,
  title text,
  state text,
  capacity integer,
  opens_at timestamptz,
  closes_at timestamptz,
  entrants bigint,
  entered_asset text,
  pools finance.relational_pool_summary[]
)
language sql stable security definer set search_path = '' as $$
  select
    b.id,
    b.slug,
    b.title,
    b.state,
    b.capacity,
    b.opens_at,
    b.closes_at,
    b.entrants,
    (select e.asset from finance.entries e where e.battle_id = b.id and e.user_id = p_user limit 1) as entered_asset,
    coalesce(
      (select array_agg(
        row(p.asset, p.entry_amount, p.fee_bps, p.prize_bps, p.pool, p.bonus, p.enabled)::finance.relational_pool_summary
        order by p.asset
       ) from finance.v_active_battle_pools p where p.battle_id = b.id),
      array[]::finance.relational_pool_summary[]
    ) as pools
  from finance.v_active_battles b
  order by b.opens_at, b.id
  limit 50;
$$;

-- Refactor public.battle_catalog() to delegate to pure relational SQL function
create or replace function public.battle_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'slug', c.slug,
      'title', c.title,
      'state', c.state,
      'capacity', c.capacity,
      'opens_at', c.opens_at,
      'closes_at', c.closes_at,
      'entrants', c.entrants,
      'entered_asset', c.entered_asset,
      'pools', (
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'asset', p.asset,
            'entry_amount', p.entry_amount::text,
            'fee_bps', p.fee_bps,
            'prize_bps', p.prize_bps,
            'pool', p.pool::text,
            'bonus', p.bonus::text,
            'enabled', p.enabled
          ) order by p.asset
        ), '[]'::jsonb)
        from unnest(c.pools) p
      )
    ) order by c.opens_at, c.id
  ), '[]'::jsonb)
  from finance.get_battle_catalog_relational(auth.uid()) c;
$$;

-- 3. Relational Wallet Functions: Balances, Activity, and User Receipts Engine
create or replace function finance.get_user_balances(p_user uuid)
returns table (
  asset text,
  decimals integer,
  available bigint,
  entry_enabled boolean
)
language sql stable security definer set search_path = '' as $$
  select
    a.code as asset,
    a.decimals,
    coalesce(w.balance, 0)::bigint as available,
    a.entry_enabled
  from finance.assets a
  left join finance.accounts w on w.asset = a.code and w.owner_id = p_user and w.purpose = 'user'
  order by a.code;
$$;

create or replace function finance.get_user_activity(p_user uuid, p_limit integer default 50)
returns table (
  id uuid,
  asset text,
  amount bigint,
  kind text,
  created_at timestamptz,
  incoming boolean
)
language sql stable security definer set search_path = '' as $$
  select
    x.id,
    x.asset,
    x.amount::bigint,
    x.kind,
    x.created_at,
    (c.owner_id is not distinct from p_user) as incoming
  from finance.transfers x
  join finance.accounts d on d.id = x.debit_account
  join finance.accounts c on c.id = x.credit_account
  where d.owner_id = p_user or c.owner_id = p_user
  order by x.created_at desc, x.id desc
  limit p_limit;
$$;

create or replace function finance.get_user_receipts(p_user uuid, p_limit integer default 50)
returns table (
  id uuid,
  battle_id uuid,
  title text,
  asset text,
  created_at timestamptz,
  state text,
  rank integer,
  asset_rank integer,
  outcome text,
  entry_amount bigint,
  base_amount bigint,
  bonus_amount bigint,
  refund_amount bigint,
  returned_amount bigint,
  net_amount bigint,
  financial_result text
)
language sql stable security definer set search_path = '' as $$
  with recent as (
    select * from finance.entries
    where user_id = p_user
    order by created_at desc, id desc
    limit p_limit
  ), receipts as (
    select
      e.id,
      e.battle_id,
      b.title,
      e.asset,
      e.created_at,
      b.state,
      r.rank,
      r.asset_rank,
      case
        when b.state = 'cancelled' then 'refunded'
        when b.state <> 'settled' then 'pending'
        when r.prize_eligible then 'prize'
        else 'no_prize'
      end as outcome,
      e.amount::bigint as entry_amount,
      coalesce(a.base_amount, 0)::bigint as base_amount,
      coalesce(a.bonus_amount, 0)::bigint as bonus_amount,
      case when b.state = 'cancelled' then e.amount::bigint else 0::bigint end as refund_amount,
      case
        when b.state = 'cancelled' then e.amount::bigint
        when b.state = 'settled' then (coalesce(a.base_amount, 0)::bigint + coalesce(a.bonus_amount, 0)::bigint)
        else null
      end as returned_amount
    from recent e
    join finance.battles b on b.id = e.battle_id
    join lateral finance.entry_allocation(e.battle_id) r on r.entry_id = e.id
    left join finance.awards a on a.battle_id = e.battle_id and a.user_id = e.user_id
  )
  select
    id,
    battle_id,
    title,
    asset,
    created_at,
    state,
    rank,
    asset_rank,
    outcome,
    entry_amount,
    base_amount,
    bonus_amount,
    refund_amount,
    returned_amount,
    case when returned_amount is null then null else (returned_amount - entry_amount) end as net_amount,
    case
      when returned_amount is null then 'pending'
      when returned_amount > entry_amount then 'gain'
      when returned_amount < entry_amount then 'loss'
      else 'break_even'
    end as financial_result
  from receipts;
$$;

-- Refactor public.wallet_summary() to assemble from pure relational functions
create or replace function public.wallet_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_balances jsonb;
  v_activity jsonb;
  v_entries jsonb;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if exists(
    select 1 from (
      select battle_id from finance.entries where user_id = v_user order by created_at desc, id desc limit 50
    ) e where not finance.battle_allocation_valid(e.battle_id)
  ) then
    raise exception 'financial_reconciliation_required';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'asset', b.asset,
      'decimals', b.decimals,
      'available', b.available::text,
      'entry_enabled', b.entry_enabled
    ) order by b.asset
  ), '[]'::jsonb) into v_balances
  from finance.get_user_balances(v_user) b;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'asset', a.asset,
      'amount', a.amount::text,
      'kind', a.kind,
      'created_at', a.created_at,
      'incoming', a.incoming
    ) order by a.created_at desc, a.id desc
  ), '[]'::jsonb) into v_activity
  from finance.get_user_activity(v_user, 50) a;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'battle_id', r.battle_id,
      'title', r.title,
      'asset', r.asset,
      'created_at', r.created_at,
      'state', r.state,
      'rank', r.rank,
      'asset_rank', r.asset_rank,
      'outcome', r.outcome,
      'entry_amount', r.entry_amount::text,
      'base_amount', r.base_amount::text,
      'bonus_amount', r.bonus_amount::text,
      'refund_amount', r.refund_amount::text,
      'returned_amount', case when r.returned_amount is null then null else r.returned_amount::text end,
      'net_amount', case when r.net_amount is null then null else r.net_amount::text end,
      'financial_result', r.financial_result
    ) order by r.created_at desc, r.id desc
  ), '[]'::jsonb) into v_entries
  from finance.get_user_receipts(v_user, 50) r;

  return jsonb_build_object('balances', v_balances, 'activity', v_activity, 'entries', v_entries);
end $$;

-- 4. Relational Ledger Reconciliation
create type finance.reconciliation_metric as (
  unbalanced_assets bigint,
  account_mismatches bigint,
  receipt_mismatches bigint,
  pool_mismatches bigint,
  pending_withdrawals bigint,
  is_healthy boolean
);

create or replace function finance.get_ledger_reconciliation_relational()
returns finance.reconciliation_metric
language sql stable security definer set search_path = '' as $$
  with movements as (
    select debit_account as account_id, -amount::numeric as amount from finance.transfers
    union all select credit_account, amount::numeric from finance.transfers
  ), totals as (
    select account_id, sum(amount) as balance from movements group by account_id
  ), metrics as (
    select
      (select count(*)::bigint from (select asset from finance.accounts group by asset having sum(balance) <> 0) a) as unbalanced_assets,
      (select count(*)::bigint from finance.accounts a left join totals t on t.account_id = a.id where a.balance <> coalesce(t.balance, 0)) as account_mismatches,
      (select count(*)::bigint from finance.receipt_mismatches) as receipt_mismatches,
      (select count(*)::bigint from finance.pool_reconciliation where entry_balance <> expected_entry or bonus_balance <> expected_bonus) as pool_mismatches,
      (select count(*)::bigint from finance.withdrawals where state in ('queued', 'signed')) as pending_withdrawals
  )
  select row(
    m.unbalanced_assets,
    m.account_mismatches,
    m.receipt_mismatches,
    m.pool_mismatches,
    m.pending_withdrawals,
    (m.unbalanced_assets = 0 and m.account_mismatches = 0 and m.receipt_mismatches = 0 and m.pool_mismatches = 0)
  )::finance.reconciliation_metric
  from metrics m;
$$;

create or replace function public.ledger_reconciliation() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unbalanced_assets', r.unbalanced_assets,
    'account_mismatches', r.account_mismatches,
    'receipt_mismatches', r.receipt_mismatches,
    'pool_mismatches', r.pool_mismatches,
    'pending_withdrawals', r.pending_withdrawals
  )
  from finance.get_ledger_reconciliation_relational() r;
$$;

-- 5. Relational Solana Custody & Treasury
create type finance.sol_treasury_amounts as (
  available bigint,
  pools bigint,
  bonuses bigint,
  fees bigint,
  reserved bigint,
  total bigint
);

create type finance.sol_treasury_snapshot_record as (
  asset text,
  genesis_hash text,
  treasury text,
  amounts finance.sol_treasury_amounts,
  transfer_count bigint,
  queued_count bigint,
  signed_count bigint,
  deposit_slot bigint,
  reconciled boolean
);

create or replace function finance.get_sol_treasury_relational(p_asset text)
returns finance.sol_treasury_snapshot_record
language sql stable security definer set search_path = '' as $$
  with totals as (
    select
      coalesce(sum(balance) filter (where purpose = 'user'), 0)::bigint as available,
      coalesce(sum(balance) filter (where purpose = 'pool'), 0)::bigint as pools,
      coalesce(sum(balance) filter (where purpose = 'bonus'), 0)::bigint as bonuses,
      coalesce(sum(balance) filter (where purpose = 'fees'), 0)::bigint as fees,
      coalesce(sum(balance) filter (where purpose = 'withdrawal'), 0)::bigint as reserved,
      coalesce(sum(balance) filter (where purpose <> 'clearing'), 0)::bigint as total
    from finance.accounts where asset = p_asset
  ), rec as (
    select * from finance.get_ledger_reconciliation_relational()
  )
  select row(
    c.asset,
    c.genesis_hash,
    c.treasury,
    row(t.available, t.pools, t.bonuses, t.fees, t.reserved, t.total)::finance.sol_treasury_amounts,
    (select count(*)::bigint from finance.transfers where asset = c.asset),
    (select count(*)::bigint from finance.withdrawals where asset = c.asset and state = 'queued'),
    (select count(*)::bigint from finance.withdrawals where asset = c.asset and state = 'signed'),
    (select coalesce(max(slot), 0)::bigint from finance.solana_deposits where asset = c.asset),
    (r.account_mismatches = 0 and r.unbalanced_assets = 0 and r.receipt_mismatches = 0 and r.pool_mismatches = 0)
  )::finance.sol_treasury_snapshot_record
  from finance.solana_custody c
  cross join totals t
  cross join rec r
  where c.asset = p_asset;
$$;

create or replace function public.sol_treasury_snapshot(p_asset text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s finance.sol_treasury_snapshot_record;
begin
  s := finance.get_sol_treasury_relational(p_asset);
  if s.asset is null then
    return null;
  end if;

  return jsonb_build_object(
    'asset', s.asset,
    'genesis_hash', s.genesis_hash,
    'treasury', s.treasury,
    'amounts', jsonb_build_object(
      'available', (s.amounts).available::text,
      'pools', (s.amounts).pools::text,
      'bonuses', (s.amounts).bonuses::text,
      'fees', (s.amounts).fees::text,
      'reserved', (s.amounts).reserved::text,
      'total', (s.amounts).total::text
    ),
    'transfer_count', s.transfer_count::text,
    'queued_count', s.queued_count::text,
    'signed_count', s.signed_count::text,
    'deposit_slot', s.deposit_slot::text,
    'reconciled', s.reconciled
  );
end $$;

create or replace function finance.get_withdrawal_status_relational(p_id uuid)
returns table (
  id uuid,
  asset text,
  address text,
  amount bigint,
  state text,
  signature text,
  last_valid_block_height bigint,
  signed_transaction_hash text
)
language sql stable security definer set search_path = '' as $$
  select id, asset, address, amount, state, signature, last_valid_block_height, signed_transaction_hash
  from finance.withdrawals where id = p_id;
$$;

create or replace function public.sol_withdrawal_status(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', id, 'asset', asset, 'address', address, 'amount', amount::text,
    'state', state, 'signature', signature, 'last_valid_block_height', last_valid_block_height::text,
    'signed_transaction_hash', signed_transaction_hash
  )
  from finance.get_withdrawal_status_relational(p_id);
$$;

-- 6. Relational Certified Match Evidence View and Match Outcomes Query
create or replace view finance.v_certified_match_evidence as
select
  e.battle_id,
  e.rules_version,
  e.seed,
  e.actions_digest,
  e.evidence_digest,
  e.ranked_users,
  e.certified_at,
  o.user_id,
  o.rank,
  o.score,
  o.penalties,
  o.tie_breaker,
  o.created_at as outcome_created_at
from finance.match_evidence e
join finance.match_outcomes o on o.battle_id = e.battle_id;

create or replace function finance.get_match_outcomes_relational(p_battle uuid)
returns table (
  rank integer,
  user_id uuid,
  score numeric,
  penalties numeric,
  tie_breaker text
)
language sql stable security definer set search_path = '' as $$
  select o.rank, o.user_id, o.score, o.penalties, o.tie_breaker
  from finance.match_outcomes o
  where o.battle_id = p_battle
  order by o.rank asc;
$$;

-- 7. Authenticated Action Submission Security Definer RPC
create or replace function finance.submit_player_action(
  p_battle uuid,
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
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if not exists (select 1 from finance.entries where battle_id = p_battle and user_id = v_user) then
    raise exception 'not_entered_in_battle';
  end if;

  v_id := finance.record_relational_action(
    p_battle,
    v_user,
    p_sequence_num,
    p_action_type,
    p_points,
    p_penalties,
    p_target_side,
    p_multiplier,
    p_metadata,
    p_client_timestamp
  );

  return v_id;
end $$;

-- Grants and Privileges
-- Strict whitelist conformance: no non-whitelisted functions in public schema granted to authenticated or anon
grant usage on schema finance to authenticated, anon, service_role;

grant execute on function finance.make_pool_spec(text, bigint, integer, integer[]) to authenticated, anon, service_role;
grant execute on function finance.get_battle_catalog_relational(uuid) to authenticated, anon, service_role;
grant execute on function finance.get_user_balances(uuid) to authenticated, service_role;
grant execute on function finance.get_user_activity(uuid, integer) to authenticated, service_role;
grant execute on function finance.get_user_receipts(uuid, integer) to authenticated, service_role;
grant execute on function finance.get_ledger_reconciliation_relational() to service_role;
grant execute on function finance.get_sol_treasury_relational(text) to service_role;
grant execute on function finance.get_withdrawal_status_relational(uuid) to service_role;
grant execute on function finance.get_match_outcomes_relational(uuid) to authenticated, service_role;
grant execute on function finance.submit_player_action(uuid, integer, text, numeric, numeric, text, numeric, text, bigint) to authenticated, service_role;

grant select on finance.v_active_battle_pools to authenticated, anon, service_role;
grant select on finance.v_active_battles to authenticated, anon, service_role;
grant select on finance.v_certified_match_evidence to authenticated, service_role;

-- Revoke execute from public/anon/authenticated on operator RPCs in public
revoke all on function public.sol_treasury_snapshot(text) from public, anon, authenticated;
grant execute on function public.sol_treasury_snapshot(text) to service_role;

revoke all on function public.sol_withdrawal_status(uuid) from public, anon, authenticated;
grant execute on function public.sol_withdrawal_status(uuid) to service_role;

commit;
