-- Run on an isolated database with the migration applied. Everything rolls back.
begin;
create function pg_temp.assert(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is distinct from true then raise exception 'ASSERT: %',p_message; end if; end $$;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004');
select public.grant_credits('00000000-0000-4000-8000-000000000001',1000,'10000000-0000-4000-8000-000000000001');
select public.grant_credits('00000000-0000-4000-8000-000000000002',1000,'10000000-0000-4000-8000-000000000002');
select public.grant_credits('00000000-0000-4000-8000-000000000004',1000,'10000000-0000-4000-8000-000000000004');
select public.grant_credits('00000000-0000-4000-8000-000000000001',1000,'10000000-0000-4000-8000-000000000001');
select pg_temp.assert((select balance=1000 from finance.accounts where owner_id='00000000-0000-4000-8000-000000000001'),'grant retry does not mint twice');
do $$ begin
  begin
    perform public.grant_credits('00000000-0000-4000-8000-000000000001',1001,'10000000-0000-4000-8000-000000000001');
    raise exception 'expected idempotency conflict';
  exception when others then if sqlerrm <> 'idempotency_conflict' then raise; end if; end;
end $$;
-- Simulate a verifier-approved devnet deposit without sending any chain funds.
insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
 values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44),true,true);
insert into auth.identities(user_id,provider,provider_id)
 values('00000000-0000-4000-8000-000000000003','web3','web3:solana:'||repeat('3',44));
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000003',repeat('3',44),repeat('4',44),1000000000,12345);
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000003',repeat('3',44),repeat('4',44),1000000000,12345);
update finance.assets set entry_enabled=true where code='SOL_DEVNET';
select public.create_battle('20000000-0000-4000-8000-000000000001','test-battle','Test',4,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":500,"prize_bps":[7000,3000]},{"asset":"SOL_DEVNET","entry_amount":"100000000","fee_bps":0,"prize_bps":[7000,3000]}]');
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000004',11,'30000000-0000-4000-8000-000000000001');
select public.open_battle('20000000-0000-4000-8000-000000000001');
do $$ begin
  begin update finance.battle_pools set fee_bps=9000 where battle_id='20000000-0000-4000-8000-000000000001'; raise exception 'rules changed after opening';
  exception when others then if sqlerrm <> 'pool_rules_locked' then raise; end if; end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS');
select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS');
do $$ begin
  begin perform public.grant_credits('00000000-0000-4000-8000-000000000001',1000,gen_random_uuid()); raise exception 'grant exposed';
  exception when insufficient_privilege then null; end;
  begin perform balance from finance.accounts; raise exception 'private table exposed';
  exception when insufficient_privilege then null; end;
  begin perform public.enter_battle('20000000-0000-4000-8000-000000000001','SOL_DEVNET'); raise exception 'asset changed';
  exception when others then if sqlerrm <> 'entry_asset_locked' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
  begin perform public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS'); raise exception 'overspend accepted';
  exception when others then if sqlerrm <> 'insufficient_funds' then raise; end if; end;
end $$;
select public.enter_battle('20000000-0000-4000-8000-000000000001','SOL_DEVNET');
reset role;
select pg_temp.assert((select count(*)=3 from finance.entries where battle_id='20000000-0000-4000-8000-000000000001'),'exactly one entry per player');
select public.lock_battle('20000000-0000-4000-8000-000000000001');
select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
 '00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002']::uuid[]);
select public.settle_battle('20000000-0000-4000-8000-000000000001',array[
 '00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002']::uuid[]);
select pg_temp.assert((select base_amount=133 and bonus_amount=8 from finance.awards where user_id='00000000-0000-4000-8000-000000000001'),'credit rank one receives 70% plus bonus dust');
select pg_temp.assert((select base_amount=57 and bonus_amount=3 from finance.awards where user_id='00000000-0000-4000-8000-000000000002'),'credit rank two receives 30%');
select pg_temp.assert((select base_amount=100000000 and bonus_amount=0 and asset='SOL_DEVNET' from finance.awards where user_id='00000000-0000-4000-8000-000000000003'),'SOL winner receives only SOL, normalized to eligible field');
select pg_temp.assert(not exists(select 1 from finance.accounts where reference='20000000-0000-4000-8000-000000000001' and purpose in ('pool','bonus') and balance<>0),'settled pools empty');
select pg_temp.assert(not exists(select asset from finance.accounts group by asset having sum(balance)<>0),'each asset conserves value');
do $$ begin
  begin perform public.cancel_battle('20000000-0000-4000-8000-000000000001'); raise exception 'cancel settled accepted';
  exception when others then if sqlerrm <> 'already_settled' then raise; end if; end;
  begin update finance.transfers set amount=1; raise exception 'ledger mutation accepted';
  exception when others then if sqlerrm <> 'append_only_record' then raise; end if; end;
end $$;
select public.create_battle('20000000-0000-4000-8000-000000000002','refund-test','Refund',4,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":500,"prize_bps":[10000]}]');
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000002','CREDITS','00000000-0000-4000-8000-000000000004',10,'30000000-0000-4000-8000-000000000002');
select public.open_battle('20000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000002','CREDITS');
select public.cancel_battle('20000000-0000-4000-8000-000000000002');
select public.cancel_battle('20000000-0000-4000-8000-000000000002');
select pg_temp.assert((select count(*)=1 from finance.transfers where kind='refund'),'cancel retry refunds once');
select pg_temp.assert(not exists(select 1 from finance.accounts where reference='20000000-0000-4000-8000-000000000002' and purpose in ('pool','bonus') and balance<>0),'cancelled pools empty');
select pg_temp.assert(not exists(select asset from finance.accounts group by asset having sum(balance)<>0),'refunds conserve all assets');
-- Reserve, retry, immutable signed transaction, and finalized withdrawal.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100000000);
select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100000000);
select pg_temp.assert((select balance=900000000 from finance.accounts where owner_id='00000000-0000-4000-8000-000000000003' and asset='SOL_DEVNET'),'withdrawal reserves exactly once');
select public.save_signed_withdrawal('40000000-0000-4000-8000-000000000001',repeat('5',88),test_support.wire(repeat('5',88)),5678);
do $$ begin
  begin perform public.cancel_unsigned_withdrawal('40000000-0000-4000-8000-000000000001'); raise exception 'unsafe signed refund';
  exception when others then if sqlerrm <> 'signed_withdrawal_requires_reconciliation' then raise; end if; end;
  begin perform public.save_signed_withdrawal('40000000-0000-4000-8000-000000000001',repeat('6',88),'different-transaction',5679); raise exception 'second transaction accepted';
  exception when others then if sqlerrm <> 'signed_transaction_conflict' then raise; end if; end;
end $$;
select public.confirm_sol_withdrawal('40000000-0000-4000-8000-000000000001',repeat('5',88));
select public.confirm_sol_withdrawal('40000000-0000-4000-8000-000000000001',repeat('5',88));
select pg_temp.assert((public.ledger_reconciliation()->>'unbalanced_assets')::int=0,'withdrawal conserves assets');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::int=0,'balances reconcile to transfers');
select pg_temp.assert((public.ledger_reconciliation()->>'pending_withdrawals')::int=0,'withdrawal settled');
rollback;
