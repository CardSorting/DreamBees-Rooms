begin;
create function public.request_sol_withdrawal(p_id uuid,p_asset text,p_address text,p_amount bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=auth.uid(); v_old finance.withdrawals;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_asset not in ('SOL','SOL_DEVNET') or p_amount is null or p_amount<=0 then raise exception 'invalid_withdrawal'; end if;
  perform pg_advisory_xact_lock(hashtextextended('withdrawal:'||p_id,0));
  select * into v_old from finance.withdrawals where id=p_id;
  if found then
    if v_old.user_id<>v_user or v_old.asset<>p_asset or v_old.address<>p_address or v_old.amount<>p_amount then raise exception 'idempotency_conflict'; end if;
    return p_id;
  end if;
  if not exists(select 1 from finance.assets where code=p_asset and entry_enabled) then raise exception 'asset_not_enabled'; end if;
  -- Withdraw only to a source wallet previously verified for this account.
  if not exists(select 1 from finance.solana_deposits where user_id=v_user and sender=p_address and asset=p_asset) then raise exception 'unverified_wallet'; end if;
  perform finance.post('reserve:'||p_id,finance.account(p_asset,'user',v_user::text,v_user),finance.account(p_asset,'withdrawal',p_id::text),p_amount,'withdrawal_reserved');
  insert into finance.withdrawals(id,user_id,asset,address,amount) values(p_id,v_user,p_asset,p_address,p_amount);
  return p_id;
end $$;

-- Persist one signed transaction BEFORE broadcast. Retrying broadcasts the same
-- bytes/signature; a crash must never produce a second payout transaction.
create function public.save_signed_withdrawal(p_id uuid,p_signature text,p_transaction text,p_last_valid_block_height bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v finance.withdrawals;
begin
  select * into strict v from finance.withdrawals where id=p_id for update;
  if v.state in ('signed','confirmed') then
    if v.signature<>p_signature or v.signed_transaction<>p_transaction or v.last_valid_block_height<>p_last_valid_block_height then raise exception 'signed_transaction_conflict'; end if;
    return;
  end if;
  if v.state<>'queued' then raise exception 'withdrawal_not_queued'; end if;
  if p_signature !~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$' or p_transaction is null or length(p_transaction) not between 1 and 2000
    or p_last_valid_block_height is null or p_last_valid_block_height<=0 then raise exception 'invalid_signed_transaction'; end if;
  update finance.withdrawals set state='signed',signature=p_signature,signed_transaction=p_transaction,last_valid_block_height=p_last_valid_block_height where id=p_id;
end $$;

create function public.confirm_sol_withdrawal(p_id uuid,p_signature text) returns void
language plpgsql security definer set search_path = '' as $$
declare v finance.withdrawals;
begin
  select * into strict v from finance.withdrawals where id=p_id for update;
  if v.signature is distinct from p_signature then raise exception 'signature_mismatch'; end if;
  if v.state='confirmed' then return; end if;
  if v.state<>'signed' then raise exception 'withdrawal_not_signed'; end if;
  perform finance.post('withdrawn:'||p_id,finance.account(v.asset,'withdrawal',p_id::text),finance.account(v.asset,'clearing','onchain'),v.amount,'withdrawal_confirmed');
  update finance.withdrawals set state='confirmed' where id=p_id;
end $$;

create function public.cancel_unsigned_withdrawal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v finance.withdrawals;
begin
  select * into strict v from finance.withdrawals where id=p_id for update;
  if v.state='cancelled' then return; end if;
  if v.state<>'queued' then raise exception 'signed_withdrawal_requires_reconciliation'; end if;
  perform finance.post('withdrawal-refund:'||p_id,finance.account(v.asset,'withdrawal',p_id::text),finance.account(v.asset,'user',v.user_id::text,v.user_id),v.amount,'withdrawal_refund');
  update finance.withdrawals set state='cancelled' where id=p_id;
end $$;

create function public.withdrawal_jobs() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(t)),'[]'::jsonb) from (
    select id,user_id,asset,address,amount::text,state,signature,signed_transaction,last_valid_block_height::text
    from finance.withdrawals where state in ('queued','signed') order by created_at,id limit 100
  ) t;
$$;

create function public.ledger_reconciliation() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unbalanced_assets',(select count(*) from (select asset from finance.accounts group by asset having sum(balance)<>0) a),
    'account_mismatches',(select count(*) from finance.accounts a where a.balance <>
      coalesce((select sum(amount) from finance.transfers where credit_account=a.id),0)-coalesce((select sum(amount) from finance.transfers where debit_account=a.id),0)),
    'pending_withdrawals',(select count(*) from finance.withdrawals where state in ('queued','signed'))
  );
$$;

revoke all on function public.request_sol_withdrawal(uuid,text,text,bigint),public.save_signed_withdrawal(uuid,text,text,bigint),
 public.confirm_sol_withdrawal(uuid,text),public.cancel_unsigned_withdrawal(uuid),public.withdrawal_jobs(),public.ledger_reconciliation() from public,anon,authenticated;
grant execute on function public.request_sol_withdrawal(uuid,text,text,bigint) to authenticated;
grant execute on function public.save_signed_withdrawal(uuid,text,text,bigint),public.confirm_sol_withdrawal(uuid,text),
 public.cancel_unsigned_withdrawal(uuid),public.withdrawal_jobs(),public.ledger_reconciliation() to service_role;
commit;
