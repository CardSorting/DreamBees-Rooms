begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %',message; end if; end $$;
create function pg_temp.reject(query text,expected text) returns void language plpgsql as $$
declare v_constraint text;
begin
  begin execute query;
  exception when others then
    get stacked diagnostics v_constraint=constraint_name;
    if sqlerrm<>expected and v_constraint<>expected then raise exception 'Expected %, got % (%)',expected,sqlerrm,v_constraint; end if;
    return;
  end;
  raise exception 'Accepted invalid command: %',query;
end $$;
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
select public.grant_credits('00000000-0000-4000-8000-000000000001',1000,'10000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$select finance.account('CREDITS','user','alias','00000000-0000-4000-8000-000000000001')$q$,'user_account_reference');
select pg_temp.reject($q$update finance.accounts set reference='alias' where purpose='user'$q$,'account_identity_immutable');
select pg_temp.reject($q$update finance.accounts set asset='SOL' where purpose='user'$q$,'account_identity_immutable');
select pg_temp.reject($q$update finance.assets set decimals=0 where code='SOL'$q$,'asset_decimals_match');
select finance.account('SOL_DEVNET','clearing','onchain');
select pg_temp.reject($q$insert into finance.transfers(operation_key,asset,debit_account,credit_account,amount,kind)
 select 'forged','CREDITS',d.id,c.id,1,'deposit' from finance.accounts d,finance.accounts c where d.asset='SOL_DEVNET' and c.purpose='user'$q$,'debit_asset_matches');
select public.create_battle('20000000-0000-4000-8000-000000000001','contract','Contract',2,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":500,"prize_bps":[7000,3000]}]');
select public.create_battle('20000000-0000-4000-8000-000000000002','other','Other',2,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
select pg_temp.reject($q$update finance.battle_pools set pool_account=(select pool_account from finance.battle_pools where battle_id='20000000-0000-4000-8000-000000000002') where battle_id='20000000-0000-4000-8000-000000000001'$q$,'pool_identity_immutable');
do $$ declare split text; begin
  foreach split in array array['array[10000,null]','array[]::integer[]','array[0,10000]','array[-1,10001]','array[9999]','array[[7000,3000]]','''[0:1]={7000,3000}''::integer[]'] loop
    perform pg_temp.reject('update finance.battle_pools set prize_bps='||split||' where battle_id=''20000000-0000-4000-8000-000000000001''','valid_prize_split');
  end loop;
end $$;
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000001',10,'30000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$update finance.battle_pools set fee_bps=9000 where battle_id='20000000-0000-4000-8000-000000000001'$q$,'funded_pool_rules_locked');
select pg_temp.reject($q$delete from finance.battle_pools where battle_id='20000000-0000-4000-8000-000000000001'$q$,'funded_pool_rules_locked');
select public.open_battle('20000000-0000-4000-8000-000000000001');
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000001',10,'30000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000001',11,'30000000-0000-4000-8000-000000000001')$q$,'idempotency_conflict');
select pg_temp.reject($q$select public.fund_battle_bonus('20000000-0000-4000-8000-000000000002','CREDITS','00000000-0000-4000-8000-000000000001',10,'30000000-0000-4000-8000-000000000001')$q$,'idempotency_conflict');
select pg_temp.reject($q$select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000001',10,gen_random_uuid())$q$,'battle_not_draft');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS');
select public.lock_battle('20000000-0000-4000-8000-000000000001');
select pg_temp.reject($q$insert into finance.awards values('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','SOL',1,0)$q$,'award_entry_asset_matches');
select public.cancel_battle('20000000-0000-4000-8000-000000000001');
select public.fund_battle_bonus('20000000-0000-4000-8000-000000000001','CREDITS','00000000-0000-4000-8000-000000000001',10,'30000000-0000-4000-8000-000000000001');
select pg_temp.assert((select count(*)=1 from finance.bonus_funding),'one funding receipt across lifecycle retries');
select pg_temp.assert((select balance=1000 from finance.accounts where purpose='user'),'refund returns entry and sponsor funds exactly');
select pg_temp.assert((public.ledger_reconciliation()->>'account_mismatches')::integer=0,'pool commands reconcile');
select pg_temp.assert((public.ledger_reconciliation()->>'unbalanced_assets')::integer=0,'pool commands conserve assets');
rollback;
