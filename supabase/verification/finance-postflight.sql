-- Operator verification only. Unlike test fixtures, this never seeds or writes
-- data. READ ONLY is enforced by PostgreSQL for this entire transaction, even
-- inside the security-definer reconciliation RPC. Customer rows are not output.
begin transaction read only;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $$
declare report jsonb:=public.ledger_reconciliation();
begin
  if (report->>'account_mismatches')::bigint is distinct from 0
    or (report->>'unbalanced_assets')::bigint is distinct from 0
    or (report->>'receipt_mismatches')::bigint is distinct from 0
    or (report->>'pool_mismatches')::bigint is distinct from 0
    then raise exception 'postflight_reconciliation_failed'; end if;
  if to_regprocedure('finance.battle_allocation_valid(uuid)') is null
    or not exists(select 1 from pg_catalog.pg_trigger where tgrelid='finance.battles'::regclass
      and tgname='validate_battle_completion' and tgenabled='O')
    or exists(select 1 from finance.battles where not finance.battle_allocation_valid(id))
    then raise exception 'postflight_battle_allocation_failed'; end if;
  if to_regprocedure('public.sol_treasury_snapshot(text)') is null
    or not pg_catalog.has_function_privilege('service_role','public.sol_treasury_snapshot(text)','EXECUTE')
    or pg_catalog.has_function_privilege('anon','public.sol_treasury_snapshot(text)','EXECUTE')
    or pg_catalog.has_function_privilege('authenticated','public.sol_treasury_snapshot(text)','EXECUTE')
    then raise exception 'postflight_treasury_snapshot_access'; end if;
  if exists(select 1 from finance.solana_custody) or
    (select count(*) from finance.assets where code in ('SOL','SOL_DEVNET') and not entry_enabled)<>2
    then raise exception 'postflight_custody_must_remain_inactive'; end if;
  if exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('withdrawal_jobs','save_signed_withdrawal','confirm_sol_withdrawal')
    and pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')) then raise exception 'postflight_legacy_worker_access'; end if;
  if exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('claim_sol_withdrawals','save_leased_sol_withdrawal','confirm_leased_sol_withdrawal','release_sol_withdrawal_claim','sol_withdrawal_status')
    and (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')))
    then raise exception 'postflight_worker_exposed'; end if;
  if not exists(select 1 from pg_catalog.pg_attribute where attrelid='finance.withdrawals'::regclass
      and attname='signed_transaction_hash' and attgenerated='s' and not attisdropped)
    or (select count(*) from pg_catalog.pg_constraint where conrelid='finance.withdrawals'::regclass
      and conname in ('withdrawal_wire_matches_signature','withdrawal_safe_integers') and convalidated)<>2
    then raise exception 'postflight_signed_wire_schema_missing'; end if;
  if exists(select 1 from finance.withdrawals where state in ('signed','confirmed')
      and (not finance.solana_wire_matches(signed_transaction,signature)
        or signed_transaction_hash is distinct from encode(sha256(decode(signed_transaction,'base64')),'hex')))
    then raise exception 'postflight_signed_wire_mismatch'; end if;
end $$;
select pg_catalog.current_setting('transaction_read_only') as transaction_read_only,
  public.ledger_reconciliation() as reconciliation,
  (select count(*) from finance.withdrawals where state in ('signed','confirmed')
    and not finance.solana_wire_matches(signed_transaction,signature)) as signed_wire_mismatches;
rollback;
