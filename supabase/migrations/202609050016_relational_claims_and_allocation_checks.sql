-- Migration 016: Relational Claims Engine, Native Settlement Allocations, and Settlement Ledger View
-- Migrates worker claims from JSON concatenation to pure relational set-returning SQL,
-- binds settlement validation to native PostgreSQL uuid[] array equality, and provides relational settlement views.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Relational Leased Withdrawal Job Composite Type
create type finance.leased_withdrawal_job as (
  id uuid,
  asset text,
  address text,
  amount bigint,
  state text,
  signature text,
  signed_transaction text,
  last_valid_block_height bigint,
  lease_token uuid,
  lease_until timestamptz,
  treasury text,
  genesis_hash text
);

-- 2. Pure Relational Set-Returning Procedure for Claiming Withdrawals
create or replace function finance.claim_sol_withdrawals_relational(
  p_asset text,
  p_worker uuid,
  p_limit integer default 1,
  p_lease_seconds integer default 60
) returns setof finance.leased_withdrawal_job
language plpgsql security definer set search_path = '' as $$
declare
  c finance.solana_custody;
  v finance.withdrawals;
begin
  if p_asset is null or p_asset not in ('SOL','SOL_DEVNET') or p_worker is null or p_limit is null or p_limit not between 1 and 20
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then raise exception 'invalid_withdrawal_claim'; end if;
  select * into c from finance.solana_custody where asset = p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;

  for v in select * from finance.withdrawals where asset = p_asset
    and (state = 'signed' or (state = 'queued' and c.processing_enabled))
    and (lease_until is null or lease_until <= clock_timestamp())
    order by created_at, id limit p_limit for update skip locked
  loop
    if not finance.withdrawal_receipt_valid(v) then raise exception 'withdrawal_receipt_mismatch'; end if;
    update finance.withdrawals set
      lease_token = gen_random_uuid(),
      lease_worker = p_worker,
      lease_until = clock_timestamp() + make_interval(secs => p_lease_seconds),
      claim_count = claim_count + 1
    where id = v.id returning * into v;

    return next row(
      v.id, v.asset, v.address, v.amount, v.state, v.signature, v.signed_transaction,
      v.last_valid_block_height, v.lease_token, v.lease_until, c.treasury, c.genesis_hash
    )::finance.leased_withdrawal_job;
  end loop;
end $$;

-- 3. Refactor public.claim_sol_withdrawals to delegate to pure relational procedure
create or replace function public.claim_sol_withdrawals(
  p_asset text,
  p_worker uuid,
  p_limit integer default 1,
  p_lease_seconds integer default 60
) returns jsonb
language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', j.id,
      'asset', j.asset,
      'address', j.address,
      'amount', j.amount::text,
      'state', j.state,
      'signature', j.signature,
      'signed_transaction', j.signed_transaction,
      'last_valid_block_height', case when j.last_valid_block_height is null then null else j.last_valid_block_height::text end,
      'lease_token', j.lease_token,
      'lease_until', j.lease_until,
      'treasury', j.treasury,
      'genesis_hash', j.genesis_hash
    )
  ), '[]'::jsonb)
  from finance.claim_sol_withdrawals_relational(p_asset, p_worker, p_limit, p_lease_seconds) j;
$$;

-- 4. Native Array Equality in finance.battle_allocation_valid
create or replace function finance.battle_allocation_valid(p_battle uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from finance.battles b where b.id = p_battle
    and case when b.state = 'settled' then
      exists(select 1 from finance.settlements s where s.battle_id = b.id
        and (
          (s.ranked_users is not null and s.ranked_users = (select array_agg(r.user_id order by r.rank) from finance.results r where r.battle_id = b.id))
          or (s.results is not null and s.results = (select jsonb_agg(r.user_id order by r.rank) from finance.results r where r.battle_id = b.id))
        ))
      and (select count(*) from finance.entries where battle_id = b.id) > 0
      and (select count(*) from finance.results where battle_id = b.id) = (select count(*) from finance.entries where battle_id = b.id)
      and (select max(rank) from finance.results where battle_id = b.id) = (select count(*) from finance.entries where battle_id = b.id)
      and not exists(
        select 1 from finance.entry_allocation(b.id) e full join
          (select * from finance.awards where battle_id = p_battle) a on a.user_id = e.user_id
        where case when e.prize_eligible then
          (a.asset, a.base_amount::numeric, a.bonus_amount::numeric) is distinct from (e.asset, e.base_amount, e.bonus_amount)
          else a.user_id is not null end)
    else not exists(select 1 from finance.results where battle_id = b.id)
    end);
$$;

-- 5. Relational Settlement Rankings View and Inspection Function
create or replace view finance.v_settlement_rankings as
select
  s.battle_id,
  s.created_at as settled_at,
  r.user_id,
  r.rank,
  a.asset,
  coalesce(a.base_amount, 0)::bigint as base_amount,
  coalesce(a.bonus_amount, 0)::bigint as bonus_amount
from finance.settlements s
join finance.results r on r.battle_id = s.battle_id
left join finance.awards a on a.battle_id = s.battle_id and a.user_id = r.user_id;

create or replace function finance.get_settlement_rankings(p_battle uuid)
returns table (
  rank integer,
  user_id uuid,
  asset text,
  base_amount bigint,
  bonus_amount bigint
)
language sql stable security definer set search_path = '' as $$
  select v.rank, v.user_id, v.asset, v.base_amount, v.bonus_amount
  from finance.v_settlement_rankings v
  where v.battle_id = p_battle
  order by v.rank asc;
$$;

-- 6. Relax JSON Requirements: Set default '[]'::jsonb for legacy JSON columns
alter table finance.match_evidence alter column outcomes set default '[]'::jsonb;
alter table finance.settlements alter column results set default '[]'::jsonb;

-- Permissions and Whitelist Isolation
revoke all on function public.claim_sol_withdrawals(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_sol_withdrawals(text, uuid, integer, integer) to service_role;
grant execute on function finance.claim_sol_withdrawals_relational(text, uuid, integer, integer) to service_role;
grant execute on function finance.get_settlement_rankings(uuid) to authenticated, service_role;
grant select on finance.v_settlement_rankings to authenticated, service_role;

commit;
