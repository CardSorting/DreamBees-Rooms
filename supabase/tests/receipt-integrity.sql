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
  raise exception 'Accepted mismatched financial intent: %',query;
end $$;
insert into auth.users values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
select public.grant_credits('00000000-0000-4000-8000-000000000001',1000,gen_random_uuid());
select public.create_battle('20000000-0000-4000-8000-000000000001','receipts','Receipts',2,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":500,"prize_bps":[10000]}]');
-- The correct asset and amount are insufficient: debit ownership must match.
select pg_temp.reject($q$do $body$ declare v uuid; begin
  v:=finance.post('entry:20000000-0000-4000-8000-000000000001:00000000-0000-4000-8000-000000000002',
    finance.account('CREDITS','user','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),
    finance.account('CREDITS','pool','20000000-0000-4000-8000-000000000001'),100,'entry');
  insert into finance.entries(battle_id,asset,user_id,amount,transfer_id)
    values('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000002',100,v);
end $body$$q$,'entry_receipt_mismatch');
select pg_temp.reject($q$do $body$ declare v uuid; begin
  v:=finance.post('bonus:30000000-0000-4000-8000-000000000001',
    finance.account('CREDITS','user','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),
    finance.account('CREDITS','bonus','20000000-0000-4000-8000-000000000001'),10,'bonus_funding');
  insert into finance.bonus_funding values('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000002',10,v);
end $body$$q$,'bonus_receipt_mismatch');
select pg_temp.reject($q$do $body$ declare v uuid; begin
  v:=finance.post('deposit:'||repeat('2',88),finance.account('SOL_DEVNET','clearing','onchain'),
    finance.account('SOL_DEVNET','user','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),100,'deposit');
  insert into finance.solana_deposits(signature,asset,user_id,sender,treasury,amount,slot,transfer_id)
    values(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000002',repeat('3',44),repeat('4',44),100,123,v);
end $body$$q$,'deposit_receipt_mismatch');
select pg_temp.reject($q$insert into finance.withdrawals(id,user_id,asset,address,amount)
 values('40000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100)$q$,'withdrawal_receipt_mismatch');
select pg_temp.assert((select count(*)=1 from finance.transfers),'failed receipts roll back postings');
select public.open_battle('20000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS');
savepoint unrecorded_pool_funds;
-- A balanced posting alone does not prove legitimate pool funding. Existing
-- arithmetic reconciliation would report both zeroes while paying this extra.
select finance.post('test-unrecorded',finance.account('CREDITS','clearing','issuance'),
 finance.account('CREDITS','pool','20000000-0000-4000-8000-000000000001'),1,'credit_grant');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::integer=0,'posting history still matches balances');
select pg_temp.assert((public.ledger_reconciliation()->>'unbalanced_assets')::integer=0,'posting remains balanced');
select pg_temp.assert((public.ledger_reconciliation()->>'pool_mismatches')::integer=1,'unrecorded pool funds are detected');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select pg_temp.reject($q$select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS')$q$,'pool_reconciliation_failed');
select public.lock_battle('20000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',array['00000000-0000-4000-8000-000000000001']::uuid[])$q$,'pool_reconciliation_failed');
select pg_temp.reject($q$select public.cancel_battle('20000000-0000-4000-8000-000000000001')$q$,'pool_reconciliation_failed');
select pg_temp.assert(not exists(select 1 from finance.settlements),'unreconciled pool does not settle');
rollback to unrecorded_pool_funds;
select public.cancel_battle('20000000-0000-4000-8000-000000000001');

insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
 values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44),true,true);
insert into auth.identities(user_id,provider,provider_id)
 values('00000000-0000-4000-8000-000000000001','web3','web3:solana:'||repeat('3',44));
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),100,123);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100);
savepoint damaged_reservation;
select finance.post('test-withdrawal-drift',finance.account('SOL_DEVNET','withdrawal','40000000-0000-4000-8000-000000000001'),
 finance.account('SOL_DEVNET','clearing','onchain'),1,'withdrawal_confirmed');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::integer=0,'reservation drift can still have balanced transfers');
select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::integer=1,'reservation liability mismatch detected');
select pg_temp.reject($q$select public.save_signed_withdrawal('40000000-0000-4000-8000-000000000001',repeat('5',88),test_support.wire(repeat('5',88)),999)$q$,'withdrawal_receipt_mismatch');
select pg_temp.assert((select state='queued' from finance.withdrawals),'inconsistent reservation cannot advance to signed');
rollback to damaged_reservation;
select public.cancel_unsigned_withdrawal('40000000-0000-4000-8000-000000000001');
select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::integer=0,'receipts reconcile after valid cancellation');
select pg_temp.assert((public.ledger_reconciliation()->>'pool_mismatches')::integer=0,'terminal pools reconcile');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::integer=0,'all balances reconcile');
rollback;
