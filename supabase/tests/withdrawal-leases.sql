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
  raise exception 'Accepted invalid command: %',query;
end $$;
insert into auth.users values ('a0000000-0000-4000-8000-000000000001');
insert into auth.identities(user_id,provider,provider_id)
  values('a0000000-0000-4000-8000-000000000001','web3','web3:solana:'||repeat('3',44));
insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
  values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44),true,true);
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','a0000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123);
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select public.request_sol_withdrawal('a0000000-0000-4000-8000-000000000002','SOL_DEVNET',repeat('3',44),100);
select pg_temp.assert(not has_function_privilege('service_role','public.withdrawal_jobs()','EXECUTE')
  and not has_function_privilege('service_role','public.save_signed_withdrawal(uuid,text,text,bigint)','EXECUTE')
  and not has_function_privilege('service_role','public.confirm_sol_withdrawal(uuid,text)','EXECUTE'),'old service bypasses revoked');
select pg_temp.assert(public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid())='[]'::jsonb,'new processing defaults off');
select pg_temp.reject($q$select public.claim_sol_withdrawals('SOL_DEVNET',null)$q$,'invalid_withdrawal_claim');
select pg_temp.reject($q$select public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid(),21)$q$,'invalid_withdrawal_claim');
select pg_temp.reject($q$select public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid(),1,0)$q$,'invalid_withdrawal_claim');
update finance.solana_custody set processing_enabled=true;
set local role service_role;
do $$ declare jobs jsonb; token uuid;
begin
  jobs:=public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid());
  perform pg_temp.assert(jsonb_array_length(jobs)=1 and not (jobs->0 ? 'user_id') and jobs->0->>'amount'='100','claim minimal identifiers and exact amount');
  token:=(jobs->0->>'lease_token')::uuid;
  perform pg_temp.assert(not (public.sol_withdrawal_status('a0000000-0000-4000-8000-000000000002') ?| array['user_id','lease_token','signed_transaction']),
    'inspection omits identity, claim token and transaction bytes');
  perform set_config('test.old_token',token::text,true);
  perform pg_temp.assert(public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid())='[]'::jsonb,'second worker cannot steal active lease');
  perform pg_temp.reject($q$select public.cancel_unsigned_withdrawal('a0000000-0000-4000-8000-000000000002')$q$,'withdrawal_lease_active');
  perform pg_temp.reject($q$select public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',null,repeat('6',88),test_support.wire(repeat('6',88)),999)$q$,'withdrawal_lease_lost');
end $$;
reset role;
-- Test clock expiry without sleeping or weakening production lease bounds.
update finance.withdrawals set lease_until=clock_timestamp()-interval '1 second';
select pg_temp.reject($q$select public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',current_setting('test.old_token')::uuid,repeat('6',88),test_support.wire(repeat('6',88)),999)$q$,'withdrawal_lease_lost');
set local role service_role;
select set_config('test.new_token',(public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid())->0->>'lease_token'),true);
select pg_temp.assert(current_setting('test.old_token')<>current_setting('test.new_token'),'reclaim replaces token');
select pg_temp.reject($q$select public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',current_setting('test.old_token')::uuid,repeat('6',88),test_support.wire(repeat('6',88)),999)$q$,'withdrawal_lease_lost');
reset role;
update finance.solana_custody set processing_enabled=false;
select pg_temp.reject($q$select public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',current_setting('test.new_token')::uuid,repeat('6',88),test_support.wire(repeat('6',88)),999)$q$,'withdrawal_processing_disabled');
update finance.solana_custody set processing_enabled=true;
set local role service_role;
select public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',current_setting('test.new_token')::uuid,repeat('6',88),test_support.wire(repeat('6',88)),999);
select public.release_sol_withdrawal_claim('a0000000-0000-4000-8000-000000000002',current_setting('test.new_token')::uuid);
reset role;
update finance.solana_custody set processing_enabled=false,withdrawals_enabled=false;
set local role service_role;
do $$ declare jobs jsonb; token uuid;
begin
  jobs:=public.claim_sol_withdrawals('SOL_DEVNET',gen_random_uuid());
  perform pg_temp.assert(jobs->0->>'state'='signed' and jobs->0->>'signed_transaction'=test_support.wire(repeat('6',88)),'pause allows signed recovery with identical bytes');
  token:=(jobs->0->>'lease_token')::uuid;
  perform set_config('test.final_token',token::text,true);
  perform public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',token,repeat('6',88),test_support.wire(repeat('6',88)),999);
  perform pg_temp.reject(format($q$select public.save_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',%L,repeat('6',88),'replacement',999)$q$,token),'signed_transaction_conflict');
  perform pg_temp.reject($q$select public.confirm_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',current_setting('test.new_token')::uuid,repeat('6',88))$q$,'withdrawal_lease_lost');
  perform pg_temp.reject($q$select public.cancel_unsigned_withdrawal('a0000000-0000-4000-8000-000000000002')$q$,'signed_withdrawal_requires_reconciliation');
  perform public.confirm_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',token,repeat('6',88));
  perform public.confirm_leased_sol_withdrawal('a0000000-0000-4000-8000-000000000002',token,repeat('6',88));
end $$;
reset role;
select pg_temp.assert((select claim_count=3 from finance.withdrawals),'claim attempts recorded');
select pg_temp.assert((select count(*)=1 from finance.transfers where kind='withdrawal_confirmed'),'confirmation retries post once');
select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::integer=0,'fenced completion reconciles');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::integer=0,'fenced completion conserves balances');
rollback;
