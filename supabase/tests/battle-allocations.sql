begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %',message; end if; end $$;
create function pg_temp.reject(query text,expected text) returns void language plpgsql as $$
begin
  begin execute query;
  exception when others then
    if sqlerrm<>expected then raise exception 'Expected %, got %',expected,sqlerrm; end if;
    return;
  end;
  raise exception 'Accepted invalid allocation: %',query;
end $$;
-- Fixtures use local clearing only. No external deposit or chain claim is made.
insert into auth.users values
 ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004');
do $$ declare u uuid; a text; begin
  for u in select id from auth.users loop
    foreach a in array array['CREDITS','SOL_DEVNET'] loop
      perform finance.post('fixture:'||a||':'||u,finance.account(a,'clearing','fixture'),finance.account(a,'user',u::text,u),100000,'fixture');
    end loop;
  end loop;
end $$;
update finance.assets set entry_enabled=true where code='SOL_DEVNET';

create function pg_temp.battle(p_id uuid,p_fee integer,p_split integer[],p_bonus bigint default 11,p_amount bigint default 100) returns void
language plpgsql as $$
begin
  perform public.create_battle(p_id,'allocation-'||p_id,'Allocation fixture',4,now()-interval '1 hour',now()+interval '1 hour',
    jsonb_build_array(jsonb_build_object('asset','CREDITS','entry_amount',p_amount::text,'fee_bps',p_fee,'prize_bps',p_split)));
  if p_bonus>0 then perform public.fund_battle_bonus(p_id,'CREDITS','00000000-0000-4000-8000-000000000004',p_bonus,gen_random_uuid()); end if;
  perform public.open_battle(p_id);
  for i in 1..3 loop
    perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-'||lpad(i::text,12,'0'),true);
    perform public.enter_battle(p_id,'CREDITS');
  end loop;
  perform public.lock_battle(p_id);
end $$;

select pg_temp.battle('20000000-0000-4000-8000-000000000001',500,array[7000,3000]);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select pg_temp.assert(public.wallet_summary()->'entries'->0->>'outcome'='pending'
  and public.wallet_summary()->'entries'->0->>'net_amount' is null,'unsettled entry does not report a loss');
reset role;
-- Full, ordered, one-dimensional canonical rankings only.
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
  ['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']]::uuid[])$q$,'invalid_results');
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',
  '[0:2]={00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002,00000000-0000-4000-8000-000000000003}'::uuid[])$q$,'invalid_results');
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
  '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002']::uuid[])$q$,'invalid_results');
select pg_temp.reject($q$update finance.battles set state='settled' where id='20000000-0000-4000-8000-000000000001'$q$,'pool_reconciliation_failed');
-- Force a late posting failure: already-created ranks, bonus and fee must roll back.
create function pg_temp.fail_prize() returns trigger language plpgsql as $$
begin if new.kind='prize' then raise exception 'injected_posting_failure'; end if; return new; end $$;
create trigger test_fail_prize before insert on finance.transfers for each row execute function pg_temp.fail_prize();
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
  '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']::uuid[])$q$,'injected_posting_failure');
select pg_temp.assert(not exists(select 1 from finance.results) and not exists(select 1 from finance.transfers where kind in ('fee','bonus','prize')),'late failure leaves no partial allocation');
select pg_temp.assert((select balance=300 from finance.accounts where purpose='pool'),'failed execution preserves full entry liability');
drop trigger test_fail_prize on finance.transfers;
select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
  '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']::uuid[]);
select pg_temp.assert((select base_amount=200 and bonus_amount=8 from finance.awards where user_id='00000000-0000-4000-8000-000000000001'),'rank one gets 200 base plus 8 bonus including independent dust');
select pg_temp.assert((select base_amount=85 and bonus_amount=3 from finance.awards where user_id='00000000-0000-4000-8000-000000000002'),'rank two gets 85 base plus 3 bonus');
select pg_temp.assert((select amount=15 from finance.transfers where kind='fee'),'5 percent fee excludes sponsor funding');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select pg_temp.assert(public.wallet_summary()->'entries'->0->>'outcome'='prize'
  and public.wallet_summary()->'entries'->0->>'financial_result'='loss'
  and public.wallet_summary()->'entries'->0->>'net_amount'='-12','prize recipient can still have a net loss');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select pg_temp.assert(jsonb_array_length(public.wallet_summary()->'entries')=1
  and public.wallet_summary()->'entries'->0->>'outcome'='no_prize'
  and public.wallet_summary()->'entries'->0->>'returned_amount'='0'
  and public.wallet_summary()->'entries'->0->>'net_amount'='-100','non-winning entrant has an explicit, private loss receipt');
select pg_temp.assert(not (public.wallet_summary()->'entries'->0 ?| array['user_id','ranked_users','address','transfer_id','account_id']), 'receipt omits identities and counterparty identifiers');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
select pg_temp.assert(public.wallet_summary()->'entries'='[]'::jsonb,'sponsor cannot read entrant receipts');
reset role;
select pg_temp.reject($q$insert into finance.awards values('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','CREDITS',1,0)$q$,'allocation_receipt_locked');
select pg_temp.reject($q$select finance.post('late-funding',finance.account('CREDITS','clearing','fixture'),
  finance.account('CREDITS','pool','20000000-0000-4000-8000-000000000001'),1,'fixture')$q$,'terminal_pool_closed');

-- Audit and retries fail closed even after privileged historical corruption.
savepoint damaged_award;
alter table finance.awards disable trigger immutable_awards;
update finance.awards set base_amount=base_amount+1 where user_id='00000000-0000-4000-8000-000000000001';
alter table finance.awards enable trigger immutable_awards;
select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::int=1,'allocation damage participates in existing reconciliation alarm');
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
  '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']::uuid[])$q$,'pool_reconciliation_failed');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select pg_temp.reject('select public.wallet_summary()','financial_reconciliation_required');
rollback to damaged_award;

select pg_temp.battle('20000000-0000-4000-8000-000000000002',500,array[10000]);
select public.cancel_battle('20000000-0000-4000-8000-000000000002');
select public.cancel_battle('20000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select pg_temp.assert(public.wallet_summary()->'entries'->0->>'outcome'='refunded'
  and public.wallet_summary()->'entries'->0->>'refund_amount'='100'
  and public.wallet_summary()->'entries'->0->>'net_amount'='0','cancellation returns stake with no net gain or loss');
select pg_temp.assert((select count(*)=3 and sum(amount)=300 from finance.transfers where kind='refund'),'cancellation retry returns each entry exactly once');
select pg_temp.assert((select count(*)=1 and sum(amount)=11 from finance.transfers where kind='bonus_refund'),'cancellation returns sponsor principal without fees');

-- Zero-rounded and 100%-fee prize positions remain distinct from non-qualifiers.
select pg_temp.battle('20000000-0000-4000-8000-000000000003',10000,array[7000,3000],0,1);
select public.settle_battle('20000000-0000-4000-8000-000000000003',array[
  '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']::uuid[]);
select pg_temp.assert((select count(*)=2 and sum(base_amount)=0 from finance.awards where battle_id='20000000-0000-4000-8000-000000000003'),'zero-value prize positions still have awards');
select pg_temp.assert(not exists(select 1 from finance.transfers where amount<=0),'zero allocations never create zero transfers');

-- No eligible entrant in an asset: aggregate each sponsor's funding on settle.
select public.create_battle('20000000-0000-4000-8000-000000000004','unused-bonus','Unused bonus',4,now()-interval '1 hour',now()+interval '1 hour',
  '[{"asset":"CREDITS","entry_amount":"10","fee_bps":0,"prize_bps":[10000]},
    {"asset":"SOL_DEVNET","entry_amount":"100","fee_bps":500,"prize_bps":[7000,3000]}]');
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000004','SOL_DEVNET','00000000-0000-4000-8000-000000000004',7,gen_random_uuid());
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000004','SOL_DEVNET','00000000-0000-4000-8000-000000000004',4,gen_random_uuid());
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000004','SOL_DEVNET','00000000-0000-4000-8000-000000000002',3,gen_random_uuid());
select public.open_battle('20000000-0000-4000-8000-000000000004');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000004','CREDITS');
select public.lock_battle('20000000-0000-4000-8000-000000000004');
select public.settle_battle('20000000-0000-4000-8000-000000000004',array['00000000-0000-4000-8000-000000000001']::uuid[]);
select pg_temp.assert((select count(*)=2 and sum(amount)=14 from finance.transfers where asset='SOL_DEVNET' and kind='bonus_refund'),'empty asset returns all bonus to original sponsors');
select pg_temp.assert((select count(*)=0 from finance.awards where asset='SOL_DEVNET'),'unused asset creates no cross-asset winner');

-- Exact quotient arithmetic near bigint capacity; expected values calculated
-- independently with integer arithmetic, without numeric division/float casts.
select pg_temp.assert(floor(9000000000000009998::numeric*5001/10000)<>4500900000000004999::numeric,
  'regression reproduces rounded numeric division before floor at bigint scale');
insert into auth.users values('00000000-0000-4000-8000-000000000005'),('00000000-0000-4000-8000-000000000006');
select finance.post('large-a',finance.account('CREDITS','clearing','large'),
  finance.account('CREDITS','user','00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000005'),4500000000000004999,'fixture');
select finance.post('large-b',finance.account('CREDITS','clearing','large'),
  finance.account('CREDITS','user','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000006'),4500000000000004999,'fixture');
select public.create_battle('20000000-0000-4000-8000-000000000005','large-allocations','Large allocation',2,now()-interval '1 hour',now()+interval '1 hour',
  '[{"asset":"CREDITS","entry_amount":"4500000000000004999","fee_bps":5001,"prize_bps":[3333,6667]}]');
select public.open_battle('20000000-0000-4000-8000-000000000005');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
select public.enter_battle('20000000-0000-4000-8000-000000000005','CREDITS');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',true);
select public.enter_battle('20000000-0000-4000-8000-000000000005','CREDITS');
select public.lock_battle('20000000-0000-4000-8000-000000000005');
select public.settle_battle('20000000-0000-4000-8000-000000000005',array[
  '00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006']::uuid[]);
select pg_temp.assert((select amount=4500900000000004999 from finance.transfers
  where operation_key='fee:20000000-0000-4000-8000-000000000005:CREDITS'),'large fee uses exact truncated quotient');
select pg_temp.assert((select base_amount=1499550030000001667 from finance.awards where user_id='00000000-0000-4000-8000-000000000005')
  and (select base_amount=2999549970000003332 from finance.awards where user_id='00000000-0000-4000-8000-000000000006'),'large awards preserve every unit and rank-one remainder');
select pg_temp.assert(public.wallet_summary()->'entries'->0->>'returned_amount'='2999549970000003332','large receipt remains an exact decimal string');
select pg_temp.assert(not exists(select 1 from finance.battles where not finance.battle_allocation_valid(id)),'every terminal allocation reconciles');
select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::int=0
  and (public.ledger_reconciliation()->>'pool_mismatches')::int=0
  and (public.ledger_reconciliation()->>'account_mismatches')::int=0,'all financial invariants survive allocation and refund');
rollback;
