begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %',message; end if; end $$;
create function pg_temp.reject(query text,expected text) returns void language plpgsql as $$
declare v_constraint text;
begin
  begin execute query;
  exception when others then
    get stacked diagnostics v_constraint=constraint_name;
    if sqlerrm<>expected and v_constraint<>expected then raise exception 'Expected %, got % for %',expected,sqlerrm,query; end if;
    return;
  end;
  raise exception 'Accepted invalid command: %',query;
end $$;
insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
select pg_temp.assert((select count(*)=0 from finance.solana_custody),'custody ships unconfigured');
select pg_temp.assert((select bool_and(not entry_enabled) from finance.assets where code in ('SOL','SOL_DEVNET')),'SOL entries still disabled');
select pg_temp.assert(not has_table_privilege('authenticated','finance.solana_custody','SELECT') and not has_table_privilege('service_role','finance.solana_custody','UPDATE'),'configuration private even to service key');
select pg_temp.assert(not has_table_privilege('authenticated','auth.identities','INSERT'),'clients cannot mint wallet identities');
select pg_temp.reject($q$insert into finance.solana_custody(asset,genesis_hash,treasury)
 values('SOL','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44))$q$,'custody_network_matches');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('z',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'invalid_deposit');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),9007199254740992,123)$q$,'invalid_deposit');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'custody_not_configured');
insert into finance.solana_custody(asset,genesis_hash,treasury)
 values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44));
select pg_temp.assert((select not deposits_enabled and not withdrawals_enabled from finance.solana_custody),'both controls default off');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'deposits_disabled');
update finance.solana_custody set deposits_enabled=true;
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('5',44),1000,123)$q$,'treasury_mismatch');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'unverified_wallet');
-- Spoofing identity_data.sub does not establish the provider-owned identity key.
insert into auth.identities(user_id,provider,provider_id,identity_data)
 values('00000000-0000-4000-8000-000000000001','email','fake',jsonb_build_object('sub','web3:solana:'||repeat('3',44)));
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'unverified_wallet');
insert into auth.identities(user_id,provider,provider_id)
 values('00000000-0000-4000-8000-000000000001','web3','web3:solana:'||repeat('3',44));
set local role service_role;
select public.solana_custody_config('SOL_DEVNET');
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123);
reset role;
select pg_temp.reject($q$select public.record_sol_deposit(repeat('5',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000002',repeat('3',44),repeat('4',44),1000,123)$q$,'unverified_wallet');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'deposit_conflict');
select pg_temp.reject($q$select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000002',repeat('3',44),repeat('4',44),1000,123)$q$,'deposit_conflict');
select pg_temp.reject($q$update finance.solana_custody set treasury=repeat('5',44)$q$,'custody_binding_immutable');
select pg_temp.reject($q$update finance.solana_custody set genesis_hash='wrong'$q$,'custody_binding_immutable');
select pg_temp.reject($q$delete from finance.solana_custody$q$,'custody_binding_immutable');
-- Pausing deposits does not invalidate a completed receipt or block exits.
update finance.solana_custody set deposits_enabled=false;
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123);
select pg_temp.reject($q$select public.record_sol_deposit(repeat('5',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123)$q$,'deposits_disabled');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select pg_temp.reject($q$select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100)$q$,'withdrawals_disabled');
reset role;
update finance.solana_custody set withdrawals_enabled=true;
set local role authenticated;
select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100);
reset role;
select pg_temp.assert((select balance=900 from finance.accounts where owner_id='00000000-0000-4000-8000-000000000001' and asset='SOL_DEVNET'),'withdrawal works with entry and deposit switches off');
update finance.solana_custody set withdrawals_enabled=false;
set local role authenticated;
select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100);
select pg_temp.reject($q$select public.request_sol_withdrawal(gen_random_uuid(),'SOL_DEVNET',repeat('3',44),100)$q$,'withdrawals_disabled');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select pg_temp.reject($q$select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100)$q$,'idempotency_conflict');
reset role;
-- Historical deposits alone must not authorize a wallet that has been unlinked.
delete from auth.identities where provider='web3';
update finance.solana_custody set withdrawals_enabled=true;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select pg_temp.reject($q$select public.request_sol_withdrawal(gen_random_uuid(),'SOL_DEVNET',repeat('3',44),100)$q$,'unverified_wallet');
reset role;
select pg_temp.reject($q$update finance.withdrawals set address=repeat('5',44)$q$,'withdrawal_intent_immutable');
select pg_temp.reject($q$update finance.withdrawals set state='confirmed'$q$,'invalid_withdrawal_transition');
select public.save_signed_withdrawal('40000000-0000-4000-8000-000000000001',repeat('6',88),test_support.wire(repeat('6',88)),999);
select pg_temp.reject($q$update finance.withdrawals set state='cancelled'$q$,'invalid_withdrawal_transition');
select pg_temp.reject($q$update finance.withdrawals set signed_transaction='replacement'$q$,'signed_transaction_conflict');
select pg_temp.reject($q$delete from finance.withdrawals$q$,'withdrawal_immutable');
select public.confirm_sol_withdrawal('40000000-0000-4000-8000-000000000001',repeat('6',88));
select public.confirm_sol_withdrawal('40000000-0000-4000-8000-000000000001',repeat('6',88));
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::integer=0,'custody commands reconcile');
select pg_temp.assert((public.ledger_reconciliation()->>'unbalanced_assets')::integer=0,'custody commands conserve assets');
select pg_temp.assert((select count(*)=1 from finance.solana_deposits),'one receipt despite retries and rejected inputs');
select pg_temp.assert((select count(*)=1 from finance.withdrawals),'one withdrawal despite retries and rejected inputs');
-- Base58 arithmetic must stay exact at the largest possible encoded values.
select pg_temp.assert(finance.solana_base58('JEKNVnkbo3jma5nREBBJCDoXFVeKkD56V3xKrvRmWxFG',32),'max 32-byte value accepted');
select pg_temp.assert(finance.solana_base58(repeat('1',32),32),'leading zero bytes preserved');
select pg_temp.assert(not finance.solana_base58(repeat('z',44),32) and not finance.solana_base58(repeat('1',33),32),'invalid key widths rejected');
select pg_temp.assert(not finance.solana_base58(repeat('z',88),64),'overflow signature rejected');
rollback;
