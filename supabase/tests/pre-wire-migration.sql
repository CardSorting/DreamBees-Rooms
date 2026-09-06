-- Synthetic pre-009 history. Caller owns the outer rollback transaction.
insert into auth.users values ('b0000000-0000-4000-8000-000000000001');
insert into auth.identities(user_id,provider,provider_id)
  values('b0000000-0000-4000-8000-000000000001','web3','web3:solana:'||repeat('3',44));
insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
  values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44),true,true);
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','b0000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123);
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
select public.request_sol_withdrawal('b0000000-0000-4000-8000-000000000002','SOL_DEVNET',repeat('3',44),100);
select public.save_signed_withdrawal('b0000000-0000-4000-8000-000000000002',repeat('5',88),test_support.wire(repeat('5',88)),200);
