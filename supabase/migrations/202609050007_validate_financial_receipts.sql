-- Validate financial intent against its posting, and reject unreconciled pools.
-- All new objects remain private; existing public RPC signatures/ACLs survive.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create function finance.transfer_matches(p_id uuid,p_asset text,p_amount bigint,p_kind text,p_key text,p_debit uuid,p_credit uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists(select 1 from finance.transfers t where t.id=p_id and t.asset=p_asset and t.amount=p_amount
    and t.kind=p_kind and (p_key is null or t.operation_key=p_key) and t.debit_account=p_debit and t.credit_account=p_credit)
$$;
create function finance.entry_receipt_valid(e finance.entries) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from finance.battle_pools p join finance.accounts a on a.asset=e.asset and a.purpose='user' and a.owner_id=e.user_id
    where p.battle_id=e.battle_id and p.asset=e.asset and p.entry_amount=e.amount
    and finance.transfer_matches(e.transfer_id,e.asset,e.amount,'entry','entry:'||e.battle_id||':'||e.user_id,a.id,p.pool_account))
$$;
create function finance.bonus_receipt_valid(f finance.bonus_funding) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from finance.battle_pools p join finance.accounts a on a.asset=f.asset and a.purpose='user' and a.owner_id=f.sponsor_id
    where p.battle_id=f.battle_id and p.asset=f.asset
    and finance.transfer_matches(f.transfer_id,f.asset,f.amount,'bonus_funding',null,a.id,p.bonus_account))
$$;
create function finance.deposit_receipt_valid(d finance.solana_deposits) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from finance.accounts a join finance.accounts c on c.asset=d.asset and c.purpose='clearing' and c.reference='onchain'
    where a.asset=d.asset and a.purpose='user' and a.owner_id=d.user_id
    and finance.transfer_matches(d.transfer_id,d.asset,d.amount,'deposit','deposit:'||d.signature,c.id,a.id))
$$;
create function finance.withdrawal_receipt_valid(w finance.withdrawals) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from finance.accounts a
    join finance.accounts r on r.asset=w.asset and r.purpose='withdrawal' and r.reference=w.id::text
    join finance.transfers t on t.operation_key='reserve:'||w.id
    where a.asset=w.asset and a.purpose='user' and a.owner_id=w.user_id
    and finance.transfer_matches(t.id,w.asset,w.amount,'withdrawal_reserved','reserve:'||w.id,a.id,r.id)
    and r.balance=case when w.state in ('queued','signed') then w.amount else 0 end
    and (w.state in ('queued','signed') or exists(
      select 1 from finance.transfers x join finance.accounts c on c.id=x.credit_account
      where finance.transfer_matches(x.id,w.asset,w.amount,
        case when w.state='confirmed' then 'withdrawal_confirmed' else 'withdrawal_refund' end,
        case when w.state='confirmed' then 'withdrawn:'||w.id else 'withdrawal-refund:'||w.id end,r.id,c.id)
      and ((w.state='confirmed' and c.asset=w.asset and c.purpose='clearing' and c.reference='onchain')
        or (w.state='cancelled' and c.id=a.id))
    )))
$$;

create view finance.receipt_mismatches as
  select 'entry'::text as kind,e.id::text as receipt_id,e.battle_id from finance.entries e where not finance.entry_receipt_valid(e)
  union all select 'bonus_funding',f.transfer_id::text,f.battle_id from finance.bonus_funding f where not finance.bonus_receipt_valid(f)
  union all select 'deposit',d.signature,null::uuid from finance.solana_deposits d where not finance.deposit_receipt_valid(d)
  union all select 'withdrawal',w.id::text,null::uuid from finance.withdrawals w where not finance.withdrawal_receipt_valid(w);

create function finance.validate_receipt() returns trigger language plpgsql set search_path = '' as $$
begin
  case tg_table_name
    when 'entries' then
      if not finance.entry_receipt_valid(new::finance.entries) then raise exception 'entry_receipt_mismatch'; end if;
    when 'bonus_funding' then
      if not finance.bonus_receipt_valid(new::finance.bonus_funding) then raise exception 'bonus_receipt_mismatch'; end if;
    when 'solana_deposits' then
      if not finance.deposit_receipt_valid(new::finance.solana_deposits) then raise exception 'deposit_receipt_mismatch'; end if;
    when 'withdrawals' then
      if not finance.withdrawal_receipt_valid(new::finance.withdrawals) then raise exception 'withdrawal_receipt_mismatch'; end if;
    else raise exception 'unsupported_receipt';
  end case;
  return new;
end $$;
create trigger validate_entry_receipt after insert on finance.entries for each row execute function finance.validate_receipt();
create trigger validate_bonus_receipt after insert on finance.bonus_funding for each row execute function finance.validate_receipt();
create trigger validate_deposit_receipt after insert on finance.solana_deposits for each row execute function finance.validate_receipt();
create trigger validate_withdrawal_receipt after insert or update on finance.withdrawals for each row execute function finance.validate_receipt();

create index bonus_funding_pool_idx on finance.bonus_funding(battle_id,asset);
create view finance.pool_reconciliation as
  select p.battle_id,p.asset,a.balance as entry_balance,s.balance as bonus_balance,
    case when b.state in ('settled','cancelled') then 0::numeric else
      coalesce((select sum(e.amount) from finance.entries e where e.battle_id=p.battle_id and e.asset=p.asset),0) end as expected_entry,
    case when b.state in ('settled','cancelled') then 0::numeric else
      coalesce((select sum(f.amount) from finance.bonus_funding f where f.battle_id=p.battle_id and f.asset=p.asset),0) end as expected_bonus
  from finance.battle_pools p join finance.battles b on b.id=p.battle_id
  join finance.accounts a on a.id=p.pool_account join finance.accounts s on s.id=p.bonus_account;

-- Serialize with any posting touching these accounts, then inspect fresh state.
create function finance.assert_battle_funding(p_battle uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform a.id from finance.accounts a where a.id in (
    select pool_account from finance.battle_pools where battle_id=p_battle
    union all select bonus_account from finance.battle_pools where battle_id=p_battle
  ) order by a.id for update;
  if exists(select 1 from finance.pool_reconciliation where battle_id=p_battle
      and (entry_balance<>expected_entry or bonus_balance<>expected_bonus))
    or exists(select 1 from finance.receipt_mismatches where battle_id=p_battle)
    then raise exception 'pool_reconciliation_failed'; end if;
end $$;

-- Validate old rows too; trigger installation alone would miss historical drift.
do $$ begin
  if exists(select 1 from finance.receipt_mismatches) then raise exception 'historical_receipt_mismatch'; end if;
  if exists(select 1 from finance.pool_reconciliation where entry_balance<>expected_entry or bonus_balance<>expected_bonus)
    then raise exception 'historical_pool_mismatch'; end if;
end $$;

create or replace function public.ledger_reconciliation() returns jsonb language sql stable security definer set search_path = '' as $$
  with movements as (
    select debit_account as account_id,-amount::numeric as amount from finance.transfers
    union all select credit_account,amount::numeric from finance.transfers
  ), totals as (select account_id,sum(amount) as balance from movements group by account_id)
  select jsonb_build_object(
    'unbalanced_assets',(select count(*) from (select asset from finance.accounts group by asset having sum(balance)<>0) a),
    'account_mismatches',(select count(*) from finance.accounts a left join totals t on t.account_id=a.id where a.balance<>coalesce(t.balance,0)),
    'receipt_mismatches',(select count(*) from finance.receipt_mismatches),
    'pool_mismatches',(select count(*) from finance.pool_reconciliation where entry_balance<>expected_entry or bonus_balance<>expected_bonus),
    'pending_withdrawals',(select count(*) from finance.withdrawals where state in ('queued','signed'))
  );
$$;


create or replace function public.enter_battle(p_battle uuid,p_asset text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_battle finance.battles; v_pool finance.battle_pools; v_old finance.entries; v_id uuid; v_tx uuid; v_admitted_at timestamptz;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select * into v_old from finance.entries where battle_id=p_battle and user_id=v_user;
  if found then
    if v_old.asset is distinct from p_asset then raise exception 'entry_asset_locked'; end if;
    return v_old.id;
  end if;
  if v_battle.state <> 'open' or clock_timestamp() < v_battle.opens_at or clock_timestamp() >= v_battle.closes_at then raise exception 'entry_closed'; end if;
  if (select count(*) from finance.entries where battle_id=p_battle) >= v_battle.capacity then raise exception 'battle_full'; end if;
  perform 1 from finance.assets where code=p_asset and entry_enabled for share;
  if not found then raise exception 'asset_not_enabled'; end if;
  select * into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=p_asset;
  perform finance.assert_battle_funding(p_battle);
  v_tx := finance.post('entry:'||p_battle||':'||v_user,finance.account(p_asset,'user',v_user::text,v_user),v_pool.pool_account,v_pool.entry_amount,'entry');
  -- A money-account lock may also have waited past the deadline. Rejecting
  -- here rolls back the posting and any new account in this RPC transaction.
  v_admitted_at := clock_timestamp();
  if v_admitted_at < v_battle.opens_at or v_admitted_at >= v_battle.closes_at then raise exception 'entry_closed'; end if;
  insert into finance.entries(battle_id,asset,user_id,amount,transfer_id,created_at) values(p_battle,p_asset,v_user,v_pool.entry_amount,v_tx,v_admitted_at) returning id into v_id;
  return v_id;
end $$;

create or replace function public.settle_battle(p_battle uuid,p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_battle finance.battles; v_pool finance.battle_pools; v_winners uuid[]; v_count integer; v_total bigint;
  v_bonus bigint; v_fee bigint; v_net bigint; v_weight bigint; v_i integer; v_base bigint; v_extra bigint;
  v_base_left bigint; v_bonus_left bigint; v_user_account uuid; v_previous jsonb;
begin
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select results into v_previous from finance.settlements where battle_id=p_battle;
  if found then
    if v_previous is distinct from to_jsonb(p_ranked_users) then raise exception 'settlement_conflict'; end if;
    return;
  end if;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;
  v_count := coalesce(cardinality(p_ranked_users),0);
  if v_count = 0 or v_count <> (select count(*) from finance.entries where battle_id=p_battle)
    or v_count <> (select count(distinct x) from unnest(p_ranked_users) x)
    or exists(select 1 from unnest(p_ranked_users) x where not exists(select 1 from finance.entries where battle_id=p_battle and user_id=x))
    then raise exception 'invalid_results'; end if;
  perform finance.assert_battle_funding(p_battle);
  insert into finance.results select p_battle,u,ord from unnest(p_ranked_users) with ordinality t(u,ord);
  for v_pool in select * from finance.battle_pools where battle_id=p_battle order by asset loop
    select balance into v_total from finance.accounts where id=v_pool.pool_account;
    select balance into v_bonus from finance.accounts where id=v_pool.bonus_account;
    select array_agg(user_id order by rank) into v_winners from (
      select r.user_id,r.rank from finance.results r join finance.entries e using(battle_id,user_id)
      where r.battle_id=p_battle and e.asset=v_pool.asset order by r.rank limit cardinality(v_pool.prize_bps)
    ) winners;
    if coalesce(cardinality(v_winners),0)=0 then
      -- No entrants for this asset: return its sponsor funding in full.
      for v_user_account,v_extra in select finance.account(v_pool.asset,'user',sponsor_id::text,sponsor_id),sum(amount)::bigint
        from finance.bonus_funding where battle_id=p_battle and asset=v_pool.asset group by sponsor_id loop
        perform finance.post('unused-bonus:'||p_battle||':'||v_user_account,v_pool.bonus_account,v_user_account,v_extra,'bonus_refund');
      end loop;
      continue;
    end if;
    v_fee := floor(v_total::numeric*v_pool.fee_bps/10000)::bigint;
    v_net := v_total-v_fee;
    if v_fee > 0 then perform finance.post('fee:'||p_battle||':'||v_pool.asset,v_pool.pool_account,finance.account(v_pool.asset,'fees','platform'),v_fee,'fee'); end if;
    select sum(x) into v_weight from unnest(v_pool.prize_bps[1:cardinality(v_winners)]) x;
    v_base_left := v_net; v_bonus_left := v_bonus;
    -- Pay lower ranks first, assigning all rounding remainder to first place.
    for v_i in reverse cardinality(v_winners)..1 loop
      if v_i = 1 then v_base := v_base_left; v_extra := v_bonus_left;
      else
        v_base := floor(v_net::numeric*v_pool.prize_bps[v_i]/v_weight)::bigint;
        v_extra := floor(v_bonus::numeric*v_pool.prize_bps[v_i]/v_weight)::bigint;
      end if;
      v_base_left := v_base_left-v_base; v_bonus_left := v_bonus_left-v_extra;
      v_user_account := finance.account(v_pool.asset,'user',v_winners[v_i]::text,v_winners[v_i]);
      if v_base > 0 then perform finance.post('prize:'||p_battle||':'||v_winners[v_i],v_pool.pool_account,v_user_account,v_base,'prize'); end if;
      if v_extra > 0 then perform finance.post('award-bonus:'||p_battle||':'||v_winners[v_i],v_pool.bonus_account,v_user_account,v_extra,'bonus'); end if;
      insert into finance.awards values(p_battle,v_winners[v_i],v_pool.asset,v_base,v_extra);
    end loop;
  end loop;
  insert into finance.settlements values(p_battle,to_jsonb(p_ranked_users),now());
  update finance.battles set state='settled' where id=p_battle;
  perform finance.assert_battle_funding(p_battle);
end $$;

create or replace function public.cancel_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_battle finance.battles; v_entry finance.entries; v_fund finance.bonus_funding; v_pool finance.battle_pools;
begin
  select * into strict v_battle from finance.battles where id=p_battle for update;
  if v_battle.state='cancelled' then return; end if;
  if v_battle.state='settled' then raise exception 'already_settled'; end if;
  perform finance.assert_battle_funding(p_battle);
  for v_entry in select * from finance.entries where battle_id=p_battle order by user_id loop
    select * into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=v_entry.asset;
    perform finance.post('refund:'||v_entry.id,v_pool.pool_account,finance.account(v_entry.asset,'user',v_entry.user_id::text,v_entry.user_id),v_entry.amount,'refund');
  end loop;
  for v_fund in select * from finance.bonus_funding where battle_id=p_battle order by transfer_id loop
    select * into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=v_fund.asset;
    perform finance.post('bonus-refund:'||v_fund.transfer_id,v_pool.bonus_account,finance.account(v_fund.asset,'user',v_fund.sponsor_id::text,v_fund.sponsor_id),v_fund.amount,'bonus_refund');
  end loop;
  update finance.battles set state='cancelled' where id=p_battle;
  perform finance.assert_battle_funding(p_battle);
end $$;

create or replace function public.fund_battle_bonus(p_battle uuid,p_asset text,p_sponsor uuid,p_amount bigint,p_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_state text; v_pool uuid; v_transfer uuid; v_old finance.bonus_funding;
begin
  if p_key is null or p_battle is null or p_asset is null or p_sponsor is null or p_amount is null or p_amount<=0
    then raise exception 'invalid_bonus_funding'; end if;
  select state into strict v_state from finance.battles where id=p_battle for update;
  perform pg_advisory_xact_lock(hashtextextended('bonus:'||p_key,0));
  select f.* into v_old from finance.bonus_funding f join finance.transfers t on t.id=f.transfer_id where t.operation_key='bonus:'||p_key;
  if found then
    if (v_old.battle_id,v_old.asset,v_old.sponsor_id,v_old.amount) is distinct from (p_battle,p_asset,p_sponsor,p_amount)
      then raise exception 'idempotency_conflict'; end if;
    return;
  end if;
  if v_state<>'draft' then raise exception 'battle_not_draft'; end if;
  select bonus_account into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=p_asset;
  perform finance.assert_battle_funding(p_battle);
  v_transfer := finance.post('bonus:'||p_key,finance.account(p_asset,'user',p_sponsor::text,p_sponsor),v_pool,p_amount,'bonus_funding');
  insert into finance.bonus_funding values(p_battle,p_asset,p_sponsor,p_amount,v_transfer);
end $$;

revoke all on finance.receipt_mismatches,finance.pool_reconciliation from public,anon,authenticated,service_role;
revoke all on function finance.transfer_matches(uuid,text,bigint,text,text,uuid,uuid),finance.entry_receipt_valid(finance.entries),
  finance.bonus_receipt_valid(finance.bonus_funding),finance.deposit_receipt_valid(finance.solana_deposits),
  finance.withdrawal_receipt_valid(finance.withdrawals),finance.validate_receipt(),finance.assert_battle_funding(uuid)
  from public,anon,authenticated,service_role;
commit;
