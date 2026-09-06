-- Aggregate-only custody observation. No new table, signer or mutation RPC.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create function public.sol_treasury_snapshot(p_asset text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with totals as (
    select coalesce(sum(balance) filter(where purpose='user'),0) as available,
      coalesce(sum(balance) filter(where purpose='pool'),0) as pools,
      coalesce(sum(balance) filter(where purpose='bonus'),0) as bonuses,
      coalesce(sum(balance) filter(where purpose='fees'),0) as fees,
      coalesce(sum(balance) filter(where purpose='withdrawal'),0) as reserved,
      coalesce(sum(balance) filter(where purpose<>'clearing'),0) as total
    from finance.accounts where asset=p_asset
  ), reconciliation as (select public.ledger_reconciliation() as report)
  select jsonb_build_object('asset',c.asset,'genesis_hash',c.genesis_hash,'treasury',c.treasury,
    'amounts',jsonb_build_object('available',t.available::text,'pools',t.pools::text,'bonuses',t.bonuses::text,
      'fees',t.fees::text,'reserved',t.reserved::text,'total',t.total::text),
    'transfer_count',(select count(*)::text from finance.transfers where asset=c.asset),
    'queued_count',(select count(*)::text from finance.withdrawals where asset=c.asset and state='queued'),
    'signed_count',(select count(*)::text from finance.withdrawals where asset=c.asset and state='signed'),
    'deposit_slot',(select coalesce(max(slot),0)::text from finance.solana_deposits where asset=c.asset),
    'reconciled',r.report->>'account_mismatches'='0' and r.report->>'unbalanced_assets'='0'
      and r.report->>'receipt_mismatches'='0' and r.report->>'pool_mismatches'='0')
  from finance.solana_custody c cross join totals t cross join reconciliation r where c.asset=p_asset;
$$;
-- Outgoing transfers to pool/clearing accounts have a NULL owner. Return an
-- explicit false direction, retaining the existing private receipt contract.
create or replace function public.wallet_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=auth.uid(); v_balances jsonb; v_activity jsonb; v_entries jsonb;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if exists(select 1 from (select battle_id from finance.entries where user_id=v_user order by created_at desc,id desc limit 50) e
    where not finance.battle_allocation_valid(e.battle_id)) then raise exception 'financial_reconciliation_required'; end if;
  select jsonb_agg(jsonb_build_object('asset',a.code,'decimals',a.decimals,'available',coalesce(w.balance,0)::text,'entry_enabled',a.entry_enabled) order by a.code)
    into v_balances from finance.assets a left join finance.accounts w on w.asset=a.code and w.owner_id=v_user and w.purpose='user';
  select coalesce(jsonb_agg(row_to_json(t)),'[]'::jsonb) into v_activity from (
    select x.id,x.asset,x.amount::text,x.kind,x.created_at,(c.owner_id is not distinct from v_user) as incoming
    from finance.transfers x join finance.accounts d on d.id=x.debit_account join finance.accounts c on c.id=x.credit_account
    where d.owner_id=v_user or c.owner_id=v_user order by x.created_at desc,x.id limit 50
  ) t;
  with recent as (
    select * from finance.entries where user_id=v_user order by created_at desc,id desc limit 50
  ), receipts as (
    select e.id,e.battle_id,b.title,e.asset,e.created_at,b.state,r.rank,r.asset_rank,
      case when b.state='cancelled' then 'refunded' when b.state<>'settled' then 'pending'
        when r.prize_eligible then 'prize' else 'no_prize' end as outcome,
      e.amount::text as entry_amount,coalesce(a.base_amount,0)::text as base_amount,coalesce(a.bonus_amount,0)::text as bonus_amount,
      case when b.state='cancelled' then e.amount else 0 end::text as refund_amount,
      case when b.state='cancelled' then e.amount::numeric when b.state='settled' then coalesce(a.base_amount,0)::numeric+coalesce(a.bonus_amount,0) end as returned
    from recent e join finance.battles b on b.id=e.battle_id
    join lateral finance.entry_allocation(e.battle_id) r on r.entry_id=e.id
    left join finance.awards a on a.battle_id=e.battle_id and a.user_id=e.user_id
  ) select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id desc),'[]'::jsonb) into v_entries from (
    select id,battle_id,title,asset,created_at,state,rank,asset_rank,outcome,entry_amount,base_amount,bonus_amount,refund_amount,
      returned::text as returned_amount,(returned-entry_amount::numeric)::text as net_amount,
      case when returned is null then 'pending' when returned>entry_amount::numeric then 'gain'
        when returned<entry_amount::numeric then 'loss' else 'break_even' end as financial_result
    from receipts
  ) t;
  return jsonb_build_object('balances',v_balances,'activity',v_activity,'entries',v_entries);
end $$;

revoke all on function public.sol_treasury_snapshot(text) from public,anon,authenticated,service_role;
grant execute on function public.sol_treasury_snapshot(text) to service_role;
commit;
