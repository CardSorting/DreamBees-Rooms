begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %',message; end if; end $$;
insert into auth.users values('00000000-0000-4000-8000-000000000001');
insert into auth.identities(user_id,provider,provider_id)
  values('00000000-0000-4000-8000-000000000001','web3','web3:solana:'||repeat('3',44));
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET') is null,'unconfigured custody has no fabricated zero-balance assurance');
insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
  values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44),true,true);
update finance.assets set entry_enabled=true where code='SOL_DEVNET';
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123);
select public.create_battle('20000000-0000-4000-8000-000000000001','treasury-test','Treasury test',2,now()-interval '1 hour',now()+interval '1 hour',
  '[{"asset":"SOL_DEVNET","entry_amount":"200","fee_bps":500,"prize_bps":[10000]}]');
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','SOL_DEVNET','00000000-0000-4000-8000-000000000001',50,gen_random_uuid());
select public.open_battle('20000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000001','SOL_DEVNET');
select public.request_sol_withdrawal('30000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100);
set local role service_role;
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->'amounts'=
  '{"available":"650","pools":"200","bonuses":"50","fees":"0","reserved":"100","total":"1000"}'::jsonb,'funded pools and reserved withdrawals remain fully counted');
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->>'transfer_count'='4'
  and public.sol_treasury_snapshot('SOL_DEVNET')->>'deposit_slot'='123','immutable transfer count and deposit floor bind observation freshness');
select pg_temp.assert(public.sol_treasury_snapshot('SOL') is null and public.sol_treasury_snapshot('CREDITS') is null,'no network fallback or credits custody');
reset role;
select pg_temp.assert(not has_function_privilege('anon','public.sol_treasury_snapshot(text)','EXECUTE')
  and not has_function_privilege('authenticated','public.sol_treasury_snapshot(text)','EXECUTE'),'treasury snapshots are operator-only');
select public.lock_battle('20000000-0000-4000-8000-000000000001');
select public.settle_battle('20000000-0000-4000-8000-000000000001',array['00000000-0000-4000-8000-000000000001']::uuid[]);
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->'amounts'=
  '{"available":"890","pools":"0","bonuses":"0","fees":"10","reserved":"100","total":"1000"}'::jsonb,'settlement reallocates liabilities without reducing treasury coverage');
select public.save_signed_withdrawal('30000000-0000-4000-8000-000000000001',repeat('5',88),test_support.wire(repeat('5',88)),200);
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->>'signed_count'='1'
  and public.sol_treasury_snapshot('SOL_DEVNET')->>'queued_count'='0','signed principal stays reserved and visibly in flight');
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')::text not like '%00000000-0000-4000-8000-000000000001%'
  and not (public.sol_treasury_snapshot('SOL_DEVNET') ?| array['accounts','user_id','signed_transaction','signature','lease_token']),'snapshot omits customer and worker identifiers');
select public.confirm_sol_withdrawal('30000000-0000-4000-8000-000000000001',repeat('5',88));
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->'amounts'->>'total'='900'
  and public.sol_treasury_snapshot('SOL_DEVNET')->>'signed_count'='0','confirmed external payment reduces the matching liability');
savepoint drift;
update finance.accounts set balance=balance+1 where purpose='user';
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->>'reconciled'='false','inconsistent internal history cannot claim coverage');
rollback to drift;
select pg_temp.assert(public.sol_treasury_snapshot('SOL_DEVNET')->>'reconciled'='true','restored fixture reconciles');
rollback;
