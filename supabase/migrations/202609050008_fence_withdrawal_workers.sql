-- Worker claims do not authorize a signer or activate custody. Persist before
-- broadcast; reclaiming a signed intent must reuse its immutable bytes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
alter table finance.solana_custody add column processing_enabled boolean not null default false;
alter table finance.withdrawals
  add column lease_token uuid,
  add column lease_worker uuid,
  add column lease_until timestamptz,
  add column claim_count bigint not null default 0 check(claim_count>=0),
  add constraint complete_withdrawal_lease check(
    (lease_token is null and lease_worker is null and lease_until is null) or
    (lease_token is not null and lease_worker is not null and lease_until is not null)
  );
create index withdrawal_claim_queue on finance.withdrawals(asset,created_at,id) where state in ('queued','signed');

create function finance.require_withdrawal_lease(p_id uuid,p_token uuid) returns finance.withdrawals
language plpgsql set search_path = '' as $$
declare v finance.withdrawals;
begin
  select * into v from finance.withdrawals where id=p_id for update;
  if not found or p_token is null or v.lease_token is distinct from p_token or v.lease_until<=clock_timestamp()
    then raise exception 'withdrawal_lease_lost'; end if;
  if not finance.withdrawal_receipt_valid(v) then raise exception 'withdrawal_receipt_mismatch'; end if;
  return v;
end $$;

create function public.claim_sol_withdrawals(p_asset text,p_worker uuid,p_limit integer default 1,p_lease_seconds integer default 60)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c finance.solana_custody; v finance.withdrawals; result jsonb:='[]'::jsonb;
begin
  if p_asset is null or p_asset not in ('SOL','SOL_DEVNET') or p_worker is null or p_limit is null or p_limit not between 1 and 20
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then raise exception 'invalid_withdrawal_claim'; end if;
  select * into c from finance.solana_custody where asset=p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  -- Pause stops new signing. Already signed intents remain reconcilable.
  for v in select * from finance.withdrawals where asset=p_asset
    and (state='signed' or (state='queued' and c.processing_enabled))
    and (lease_until is null or lease_until<=clock_timestamp())
    order by created_at,id limit p_limit for update skip locked
  loop
    if not finance.withdrawal_receipt_valid(v) then raise exception 'withdrawal_receipt_mismatch'; end if;
    update finance.withdrawals set lease_token=gen_random_uuid(),lease_worker=p_worker,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),claim_count=claim_count+1
      where id=v.id returning * into v;
    -- Workers need a destination, not the customer's authentication identifier.
    result:=result||jsonb_build_array(jsonb_build_object('id',v.id,'asset',v.asset,'address',v.address,'amount',v.amount::text,
      'state',v.state,'signature',v.signature,'signed_transaction',v.signed_transaction,
      'last_valid_block_height',v.last_valid_block_height::text,'lease_token',v.lease_token,'lease_until',v.lease_until,
      'treasury',c.treasury,'genesis_hash',c.genesis_hash));
  end loop;
  return result;
end $$;

create function public.save_leased_sol_withdrawal(p_id uuid,p_token uuid,p_signature text,p_transaction text,p_last_valid_block_height bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v finance.withdrawals; c finance.solana_custody;
begin
  v:=finance.require_withdrawal_lease(p_id,p_token);
  select * into c from finance.solana_custody where asset=v.asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if v.state='queued' and not c.processing_enabled then raise exception 'withdrawal_processing_disabled'; end if;
  -- Recheck after a possible wait for the operator's configuration lock.
  perform finance.require_withdrawal_lease(p_id,p_token);
  perform public.save_signed_withdrawal(p_id,p_signature,p_transaction,p_last_valid_block_height);
end $$;

create function public.confirm_leased_sol_withdrawal(p_id uuid,p_token uuid,p_signature text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform finance.require_withdrawal_lease(p_id,p_token);
  -- Only the restricted verifier may assert finalized chain success. A lease
  -- proves worker ownership, not chain evidence or signature validity.
  perform public.confirm_sol_withdrawal(p_id,p_signature);
  -- Posting can wait on accounts. Expiry while waiting rolls the posting back.
  perform finance.require_withdrawal_lease(p_id,p_token);
end $$;

create function public.release_sol_withdrawal_claim(p_id uuid,p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform finance.require_withdrawal_lease(p_id,p_token);
  update finance.withdrawals set lease_token=null,lease_worker=null,lease_until=null where id=p_id;
end $$;

create function public.sol_withdrawal_status(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'asset',asset,'address',address,'amount',amount::text,
    'state',state,'signature',signature,'last_valid_block_height',last_valid_block_height::text)
  from finance.withdrawals where id=p_id;
$$;

create or replace function public.cancel_unsigned_withdrawal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v finance.withdrawals;
begin
  select * into strict v from finance.withdrawals where id=p_id for update;
  if v.state='cancelled' then return; end if;
  if v.state<>'queued' then raise exception 'signed_withdrawal_requires_reconciliation'; end if;
  if v.lease_until>clock_timestamp() then raise exception 'withdrawal_lease_active'; end if;
  perform finance.post('withdrawal-refund:'||p_id,finance.account(v.asset,'withdrawal',p_id::text),finance.account(v.asset,'user',v.user_id::text,v.user_id),v.amount,'withdrawal_refund');
  update finance.withdrawals set state='cancelled',lease_token=null,lease_worker=null,lease_until=null where id=p_id;
end $$;

-- Remove the old worker bypass and the batch endpoint that exposed user IDs.
-- Owner-only functions remain implementation helpers for the fenced RPCs.
revoke all on function public.save_signed_withdrawal(uuid,text,text,bigint),public.confirm_sol_withdrawal(uuid,text),
  public.withdrawal_jobs(),finance.require_withdrawal_lease(uuid,uuid),
  public.claim_sol_withdrawals(text,uuid,integer,integer),public.save_leased_sol_withdrawal(uuid,uuid,text,text,bigint),
  public.confirm_leased_sol_withdrawal(uuid,uuid,text),public.release_sol_withdrawal_claim(uuid,uuid),public.sol_withdrawal_status(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.claim_sol_withdrawals(text,uuid,integer,integer),
  public.save_leased_sol_withdrawal(uuid,uuid,text,text,bigint),public.confirm_leased_sol_withdrawal(uuid,uuid,text),
  public.release_sol_withdrawal_claim(uuid,uuid),public.sol_withdrawal_status(uuid) to service_role;
commit;
