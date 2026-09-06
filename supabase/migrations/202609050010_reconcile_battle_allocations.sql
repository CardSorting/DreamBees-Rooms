-- One allocation policy for execution, reconciliation and private entry receipts.
-- Preserve historical business keys and economics; never repair financial history.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Terminal checks run on every posting; indexed account lookups avoid scanning
-- all historical pools as the ledger grows.
create index battle_pools_pool_account_idx on finance.battle_pools(pool_account);
create index battle_pools_bonus_account_idx on finance.battle_pools(bonus_account);

create function finance.pool_allocation(p_battle uuid)
returns table(asset text,pool_account uuid,bonus_account uuid,entry_total numeric,bonus_total numeric,
  fee_amount numeric,prize_total numeric,winner_count integer,prize_bps integer[],weight numeric)
language sql stable set search_path = '' as $$
  with funding as (
    select p.*,coalesce((select sum(e.amount) from finance.entries e where e.battle_id=p_battle and e.asset=p.asset),0) as entries,
      coalesce((select sum(f.amount) from finance.bonus_funding f where f.battle_id=p_battle and f.asset=p.asset),0) as bonus,
      least(cardinality(p.prize_bps),(select count(*) from finance.entries e where e.battle_id=p_battle and e.asset=p.asset))::integer as winners
    from finance.battle_pools p where p.battle_id=p_battle
  ) select asset,pool_account,bonus_account,entries,bonus,div(entries*fee_bps,10000),
      entries-div(entries*fee_bps,10000),winners,prize_bps,
      coalesce((select sum(x) from unnest(prize_bps[1:winners]) x),0)::numeric
    from funding
$$;

create function finance.entry_allocation(p_battle uuid)
returns table(entry_id uuid,user_id uuid,asset text,entry_amount bigint,rank integer,asset_rank integer,
  prize_eligible boolean,base_amount numeric,bonus_amount numeric)
language sql stable set search_path = '' as $$
  with ranked as (
    select e.*,r.rank,case when r.rank is not null then
      row_number() over(partition by e.asset order by r.rank nulls last)::integer end as asset_rank
    from finance.entries e left join finance.results r using(battle_id,user_id) where e.battle_id=p_battle
  ), shares as (
    select e.*,p.prize_total,p.bonus_total,coalesce(e.asset_rank<=p.winner_count,false) as eligible,
      case when e.asset_rank<=p.winner_count then div(p.prize_total*p.prize_bps[e.asset_rank],nullif(p.weight,0)) else 0 end as base,
      case when e.asset_rank<=p.winner_count then div(p.bonus_total*p.prize_bps[e.asset_rank],nullif(p.weight,0)) else 0 end as bonus
    from ranked e join finance.pool_allocation(p_battle) p using(asset)
  ) select id,user_id,asset,amount,rank,asset_rank,eligible,
      base+case when asset_rank=1 then prize_total-sum(base) over(partition by asset) else 0 end,
      bonus+case when asset_rank=1 then bonus_total-sum(bonus) over(partition by asset) else 0 end
    from shares
$$;

-- Complete outgoing posting plan, including zero-entrant sponsor returns.
-- Zero allocations have receipts but never create zero-value transfers.
create function finance.expected_pool_transfers(p_battle uuid,p_terminal text)
returns table(operation_key text,asset text,debit_account uuid,credit_account uuid,amount numeric,kind text)
language sql stable set search_path = '' as $$
  with pools as (select * from finance.pool_allocation(p_battle)),
    allocations as (select * from finance.entry_allocation(p_battle))
  select 'fee:'||p_battle||':'||p.asset,p.asset,p.pool_account,a.id,p.fee_amount,'fee'
    from pools p left join finance.accounts a on a.asset=p.asset and a.purpose='fees' and a.reference='platform'
    where p_terminal='settled' and p.fee_amount>0
  union all select 'prize:'||p_battle||':'||e.user_id,e.asset,p.pool_account,a.id,e.base_amount,'prize'
    from allocations e join pools p using(asset) left join finance.accounts a on a.asset=e.asset and a.purpose='user' and a.owner_id=e.user_id
    where p_terminal='settled' and e.base_amount>0
  union all select 'award-bonus:'||p_battle||':'||e.user_id,e.asset,p.bonus_account,a.id,e.bonus_amount,'bonus'
    from allocations e join pools p using(asset) left join finance.accounts a on a.asset=e.asset and a.purpose='user' and a.owner_id=e.user_id
    where p_terminal='settled' and e.bonus_amount>0
  union all select 'unused-bonus:'||p_battle||':'||a.id,f.asset,p.bonus_account,a.id,sum(f.amount),'bonus_refund'
    from finance.bonus_funding f join pools p using(asset)
    left join finance.accounts a on a.asset=f.asset and a.purpose='user' and a.owner_id=f.sponsor_id
    where f.battle_id=p_battle and p_terminal='settled' and p.winner_count=0
    group by f.asset,p.bonus_account,a.id
  union all select 'refund:'||e.id,e.asset,p.pool_account,a.id,e.amount,'refund'
    from finance.entries e join pools p using(asset) left join finance.accounts a on a.asset=e.asset and a.purpose='user' and a.owner_id=e.user_id
    where e.battle_id=p_battle and p_terminal='cancelled'
  union all select 'bonus-refund:'||f.transfer_id,f.asset,p.bonus_account,a.id,f.amount,'bonus_refund'
    from finance.bonus_funding f join pools p using(asset) left join finance.accounts a on a.asset=f.asset and a.purpose='user' and a.owner_id=f.sponsor_id
    where f.battle_id=p_battle and p_terminal='cancelled'
$$;

create function finance.battle_allocation_valid(p_battle uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from finance.battles b where b.id=p_battle
    and case when b.state='settled' then
      exists(select 1 from finance.settlements s where s.battle_id=b.id
        and s.results=(select jsonb_agg(r.user_id order by r.rank) from finance.results r where r.battle_id=b.id))
      and (select count(*) from finance.entries where battle_id=b.id)>0
      and (select count(*) from finance.results where battle_id=b.id)=(select count(*) from finance.entries where battle_id=b.id)
      and (select max(rank) from finance.results where battle_id=b.id)=(select count(*) from finance.entries where battle_id=b.id)
      and not exists(
        select 1 from finance.entry_allocation(b.id) e full join
          (select * from finance.awards where battle_id=p_battle) a on a.user_id=e.user_id
        where case when e.prize_eligible then
          (a.asset,a.base_amount::numeric,a.bonus_amount::numeric) is distinct from (e.asset,e.base_amount,e.bonus_amount)
          else a.user_id is not null end)
    else not exists(select 1 from finance.results where battle_id=b.id)
      and not exists(select 1 from finance.awards where battle_id=b.id)
      and not exists(select 1 from finance.settlements where battle_id=b.id) end
    and not exists(
      select 1 from finance.expected_pool_transfers(b.id,b.state) e full join (
        select t.* from finance.transfers t where t.debit_account in (
          select pool_account from finance.battle_pools where battle_id=p_battle
          union all select bonus_account from finance.battle_pools where battle_id=p_battle)
      ) t using(operation_key)
      where e.operation_key is null or t.id is null or
        (e.asset,e.debit_account,e.credit_account,e.amount,e.kind) is distinct from
        (t.asset,t.debit_account,t.credit_account,t.amount::numeric,t.kind)))
$$;

-- Include terminal recipient/amount/ranking mismatches in the existing alarm.
create or replace view finance.receipt_mismatches as
  select 'entry'::text as kind,e.id::text as receipt_id,e.battle_id from finance.entries e where not finance.entry_receipt_valid(e)
  union all select 'bonus_funding',f.transfer_id::text,f.battle_id from finance.bonus_funding f where not finance.bonus_receipt_valid(f)
  union all select 'deposit',d.signature,null::uuid from finance.solana_deposits d where not finance.deposit_receipt_valid(d)
  union all select 'withdrawal',w.id::text,null::uuid from finance.withdrawals w where not finance.withdrawal_receipt_valid(w)
  union all select 'battle_allocation',b.id::text,b.id from finance.battles b where not finance.battle_allocation_valid(b.id);

do $$ begin
  if exists(select 1 from finance.battles where not finance.battle_allocation_valid(id))
    then raise exception 'historical_battle_allocation_mismatch'; end if;
end $$;

-- Receipt rows are append-only and can only be assembled during locked settlement.
create function finance.guard_allocation_receipt() returns trigger language plpgsql set search_path = '' as $$
begin
  perform 1 from finance.battles where id=new.battle_id and state='locked' for update;
  if not found then raise exception 'allocation_receipt_locked'; end if;
  return new;
end $$;
create trigger guard_result_allocation before insert on finance.results for each row execute function finance.guard_allocation_receipt();
create trigger guard_award_allocation before insert on finance.awards for each row execute function finance.guard_allocation_receipt();
create trigger guard_settlement_allocation before insert on finance.settlements for each row execute function finance.guard_allocation_receipt();

create function finance.validate_battle_completion() returns trigger language plpgsql set search_path = '' as $$
begin
  perform finance.assert_battle_funding(new.id);
  return new;
end $$;
create trigger validate_battle_completion after update on finance.battles for each row
  when (new.state in ('settled','cancelled') and new.state is distinct from old.state)
  execute function finance.validate_battle_completion();

create function finance.guard_terminal_pool_transfer() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists(select 1 from finance.battle_pools p join finance.battles b on b.id=p.battle_id
    where b.state in ('settled','cancelled') and
      (p.pool_account in (new.debit_account,new.credit_account) or p.bonus_account in (new.debit_account,new.credit_account)))
    then raise exception 'terminal_pool_closed'; end if;
  return new;
end $$;
create trigger guard_terminal_pool_transfer before insert on finance.transfers for each row execute function finance.guard_terminal_pool_transfer();

create or replace function public.settle_battle(p_battle uuid,p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_battle finance.battles; v_previous jsonb; v_count integer; v record;
begin
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select results into v_previous from finance.settlements where battle_id=p_battle;
  if found then
    if v_previous is distinct from to_jsonb(p_ranked_users) or array_ndims(p_ranked_users)<>1 or array_lower(p_ranked_users,1)<>1
      then raise exception 'settlement_conflict'; end if;
    perform finance.assert_battle_funding(p_battle);
    return;
  end if;
  if v_battle.state<>'locked' then raise exception 'battle_not_locked'; end if;
  v_count:=coalesce(cardinality(p_ranked_users),0);
  if v_count=0 or array_ndims(p_ranked_users)<>1 or array_lower(p_ranked_users,1)<>1
    or v_count<>(select count(*) from finance.entries where battle_id=p_battle)
    or v_count<>(select count(distinct u) from unnest(p_ranked_users) u)
    or exists(select 1 from unnest(p_ranked_users) u where not exists(select 1 from finance.entries where battle_id=p_battle and user_id=u))
    then raise exception 'invalid_results'; end if;
  perform finance.assert_battle_funding(p_battle);
  insert into finance.results select p_battle,u,ord from unnest(p_ranked_users) with ordinality t(u,ord);
  for v in select * from finance.pool_allocation(p_battle) where fee_amount>0 order by asset loop
    perform finance.account(v.asset,'fees','platform');
  end loop;
  for v in select * from finance.expected_pool_transfers(p_battle,'settled') order by asset,operation_key loop
    perform finance.post(v.operation_key,v.debit_account,v.credit_account,v.amount::bigint,v.kind);
  end loop;
  insert into finance.awards select p_battle,user_id,asset,base_amount::bigint,bonus_amount::bigint
    from finance.entry_allocation(p_battle) where prize_eligible;
  insert into finance.settlements values(p_battle,to_jsonb(p_ranked_users),clock_timestamp());
  update finance.battles set state='settled' where id=p_battle;
end $$;

create or replace function public.cancel_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_state text; v record;
begin
  select state into strict v_state from finance.battles where id=p_battle for update;
  if v_state='settled' then raise exception 'already_settled'; end if;
  perform finance.assert_battle_funding(p_battle);
  if v_state='cancelled' then return; end if;
  for v in select * from finance.expected_pool_transfers(p_battle,'cancelled') order by asset,operation_key loop
    perform finance.post(v.operation_key,v.debit_account,v.credit_account,v.amount::bigint,v.kind);
  end loop;
  update finance.battles set state='cancelled' where id=p_battle;
end $$;

-- Existing authenticated RPC; no new public identity or settlement surface.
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
    select x.id,x.asset,x.amount::text,x.kind,x.created_at,(c.owner_id=v_user) as incoming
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

revoke all on function finance.pool_allocation(uuid),finance.entry_allocation(uuid),finance.expected_pool_transfers(uuid,text),
  finance.battle_allocation_valid(uuid),finance.guard_allocation_receipt(),finance.validate_battle_completion(),finance.guard_terminal_pool_transfer()
  from public,anon,authenticated,service_role;
commit;
