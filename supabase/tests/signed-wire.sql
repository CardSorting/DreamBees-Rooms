begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %',message; end if; end $$;
create function pg_temp.reject(query text,expected text) returns void language plpgsql as $$
declare v_constraint text;
begin
  begin execute query;
  exception when others then
    get stacked diagnostics v_constraint=constraint_name;
    if sqlerrm<>expected and v_constraint<>expected then raise exception 'Expected %, got %',expected,sqlerrm; end if;
    return;
  end;
  raise exception 'Accepted invalid command: %',query;
end $$;
\ir pre-wire-migration.sql
select pg_temp.assert(finance.solana_wire_matches(test_support.wire(repeat('5',88)),repeat('5',88)),'canonical envelope matches signature');
select pg_temp.assert(not finance.solana_wire_matches(test_support.wire(repeat('5',88)),repeat('6',88)),'different signature rejected');
select pg_temp.assert(not finance.solana_wire_matches(test_support.wire(repeat('5',88))||E'\n',repeat('5',88)),'whitespace rejected');
select pg_temp.assert(not finance.solana_wire_matches('signed-fixture',repeat('5',88)),'opaque strings rejected');
select pg_temp.assert(not finance.solana_wire_matches(' ',repeat('5',88)) and not finance.solana_wire_matches('AA==',repeat('5',88)),'empty and short packets rejected');
select pg_temp.assert(not finance.solana_wire_matches(replace(encode(decode(repeat('00',1233),'hex'),'base64'),E'\n',''),repeat('5',88)),'packet limit enforced');
select pg_temp.assert(not finance.solana_wire_matches(test_support.wire(repeat('5',88)),repeat('1',64)),'missing signature rejected');
select pg_temp.assert((select signed_transaction_hash=encode(sha256(decode(test_support.wire(repeat('5',88)),'base64')),'hex') from finance.withdrawals),'database derives byte digest');
select pg_temp.reject($q$update finance.withdrawals set signed_transaction_hash=repeat('0',64)$q$,'column "signed_transaction_hash" can only be updated to DEFAULT');
select public.request_sol_withdrawal('b0000000-0000-4000-8000-000000000003','SOL_DEVNET',repeat('3',44),100);
select pg_temp.reject($q$select public.save_signed_withdrawal('b0000000-0000-4000-8000-000000000003',repeat('6',88),test_support.wire(repeat('5',88)),200)$q$,'withdrawal_wire_matches_signature');
select pg_temp.reject($q$select public.save_signed_withdrawal('b0000000-0000-4000-8000-000000000003',repeat('6',88),test_support.wire(repeat('6',88)),9007199254740992)$q$,'withdrawal_safe_integers');
select pg_temp.assert((select state='queued' and signed_transaction_hash is null from finance.withdrawals where id='b0000000-0000-4000-8000-000000000003'),'failed persistence leaves unsigned intent');
select pg_temp.assert(not has_function_privilege('service_role','finance.solana_signature_bytes(text)','EXECUTE')
  and not has_function_privilege('authenticated','finance.solana_wire_matches(text,text)','EXECUTE'),'helpers stay private');
set local role service_role;
select pg_temp.assert((public.sol_withdrawal_status('b0000000-0000-4000-8000-000000000002')->>'signed_transaction_hash') is not null
  and not (public.sol_withdrawal_status('b0000000-0000-4000-8000-000000000002') ?| array['user_id','lease_token','signed_transaction']),'recovery digest exposes no customer or claim data');
reset role;
select pg_temp.assert((public.ledger_reconciliation()->>'receipt_mismatches')::integer=0,'storage rejects invalid evidence without liability drift');
rollback;
