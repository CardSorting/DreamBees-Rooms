begin;
create function pg_temp.reject(query text, expected text) returns void language plpgsql as $$
begin
  begin
    execute query;
  exception when others then
    if sqlerrm <> expected then raise exception 'Expected %, received % for %', expected, sqlerrm, query; end if;
    return;
  end;
  raise exception 'Accepted invalid intent: %', query;
end $$;
create function pg_temp.assert(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %', message; end if; end $$;
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
select public.grant_credits('00000000-0000-4000-8000-000000000001',1000,gen_random_uuid());
select pg_temp.reject($q$select public.grant_credits('00000000-0000-4000-8000-000000000001',1,null)$q$,'invalid_transfer');
select pg_temp.reject($q$select public.grant_credits('00000000-0000-4000-8000-000000000001',0,gen_random_uuid())$q$,'invalid_transfer');
select pg_temp.reject($q$select public.grant_credits('00000000-0000-4000-8000-000000000001',-1,gen_random_uuid())$q$,'invalid_transfer');
select pg_temp.reject($q$select public.grant_credits('00000000-0000-4000-8000-000000000001',9223372036854775807,gen_random_uuid())$q$,'bigint out of range');
do $$ declare t finance.transfers; args text[]; copy text[]; i integer;
begin
  select * into strict t from finance.transfers;
  args := array[quote_literal(t.operation_key),quote_literal(t.debit_account),quote_literal(t.credit_account),t.amount::text,quote_literal(t.kind)];
  for i in 1..5 loop
    copy := args; copy[i] := 'NULL';
    perform pg_temp.reject('select finance.post('||array_to_string(copy,',')||')','invalid_transfer');
  end loop;
end $$;
select pg_temp.assert((select balance=1000 from finance.accounts where owner_id='00000000-0000-4000-8000-000000000001'),'overflow and invalid grants roll back');

-- SQL NULL differs from JSON null. Neither may create an empty competition.
do $$ declare pools text; begin
  foreach pools in array array['NULL', '''null''::jsonb', '''{}''::jsonb', '''[]''::jsonb', '''[null]''::jsonb'] loop
    perform pg_temp.reject(format('select public.create_battle(gen_random_uuid(),''invalid'',''Invalid'',2,now(),now()+interval ''1 hour'',%s)',pools),'invalid_pools');
  end loop;
  foreach pools in array array['[10000,null]','[]','null','{}','[0,10000]','[-1,10001]','[9999]'] loop
    perform pg_temp.reject(format('select public.create_battle(gen_random_uuid(),''invalid'',''Invalid'',2,now(),now()+interval ''1 hour'',%L::jsonb)',
      '[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":'||pools||'}]'),'invalid_prize_split');
  end loop;
end $$;
select pg_temp.assert((select count(*)=0 from finance.battles),'invalid configuration rolls back entirely');
-- A pre-existing malformed draft must also fail closed at admission.
insert into finance.battles(id,slug,title,capacity,opens_at,closes_at) values
 ('20000000-0000-4000-8000-000000000099','empty-draft','Empty draft',2,now(),now()+interval '1 hour');
select pg_temp.reject($q$select public.open_battle('20000000-0000-4000-8000-000000000099')$q$,'invalid_pools');

select public.create_battle('20000000-0000-4000-8000-000000000001','null-test','Null test',2,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
select public.open_battle('20000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS');
select pg_temp.reject($q$select public.enter_battle('20000000-0000-4000-8000-000000000001',null)$q$,'entry_asset_locked');
reset role;
select public.lock_battle('20000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',null)$q$,'invalid_results');
select public.settle_battle('20000000-0000-4000-8000-000000000001',array['00000000-0000-4000-8000-000000000001']::uuid[]);
select pg_temp.reject($q$select public.settle_battle('20000000-0000-4000-8000-000000000001',null)$q$,'settlement_conflict');

insert into finance.solana_custody(asset,genesis_hash,treasury,deposits_enabled,withdrawals_enabled)
 values('SOL_DEVNET','EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',repeat('4',44),true,true);
insert into auth.identities(user_id,provider,provider_id)
 values('00000000-0000-4000-8000-000000000001','web3','web3:solana:'||repeat('3',44));
select public.record_sol_deposit(repeat('2',88),'SOL_DEVNET','00000000-0000-4000-8000-000000000001',repeat('3',44),repeat('4',44),1000,123);
do $$ declare args text[] := array['repeat(''2'',88)', '''SOL_DEVNET''', '''00000000-0000-4000-8000-000000000001''', 'repeat(''3'',44)', 'repeat(''4'',44)', '1000', '123']; copy text[]; i integer;
begin
  for i in 2..7 loop
    copy := args; copy[i] := 'NULL';
    perform pg_temp.reject('select public.record_sol_deposit('||array_to_string(copy,',')||')','deposit_conflict');
  end loop;
end $$;
update finance.assets set entry_enabled=true where code='SOL_DEVNET';
set local role authenticated;
select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',repeat('3',44),100);
select pg_temp.reject($q$select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001',null,repeat('3',44),100)$q$,'invalid_withdrawal');
select pg_temp.reject($q$select public.request_sol_withdrawal('40000000-0000-4000-8000-000000000001','SOL_DEVNET',null,100)$q$,'invalid_withdrawal');
select pg_temp.reject($q$select public.request_sol_withdrawal(null,'SOL_DEVNET',repeat('3',44),100)$q$,'invalid_withdrawal');
select pg_temp.reject($q$select public.request_sol_withdrawal(gen_random_uuid(),'SOL_DEVNET',repeat('3',44),0)$q$,'invalid_withdrawal');
reset role;
select pg_temp.reject($q$select public.save_signed_withdrawal('40000000-0000-4000-8000-000000000001',null,'signed',123)$q$,'invalid_signed_transaction');
select public.save_signed_withdrawal('40000000-0000-4000-8000-000000000001',repeat('5',88),test_support.wire(repeat('5',88)),123);
do $$ declare args text[] := array['''40000000-0000-4000-8000-000000000001''', 'repeat(''5'',88)', 'test_support.wire(repeat(''5'',88))', '123']; copy text[]; i integer;
begin
  for i in 2..4 loop
    copy := args; copy[i] := 'NULL';
    perform pg_temp.reject('select public.save_signed_withdrawal('||array_to_string(copy,',')||')','signed_transaction_conflict');
  end loop;
end $$;
select pg_temp.assert((select balance=900 from finance.accounts where owner_id='00000000-0000-4000-8000-000000000001' and asset='SOL_DEVNET'),'invalid retries do not reserve again');
select pg_temp.assert((select count(*)=1 from finance.settlements),'invalid retries do not settle again');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::int=0,'balances reconcile');
select pg_temp.assert((public.ledger_reconciliation()->>'unbalanced_assets')::int=0,'assets conserved');
rollback;
