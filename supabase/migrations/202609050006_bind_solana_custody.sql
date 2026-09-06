-- Fail closed until a reviewed database configuration exists. This migration
-- neither configures a treasury nor enables deposits, withdrawals, or entries.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create function finance.solana_base58(p_value text,p_width integer) returns boolean
language plpgsql immutable set search_path = '' as $$
declare v_alphabet constant text := '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  v_number numeric := 0; v_digit integer; v_zeros integer := 0; v_bytes integer := 0; i integer;
begin
  if p_value is null or p_width is null or p_width not in (32,64) or length(p_value)<p_width
    or length(p_value)>(case when p_width=32 then 44 else 88 end) then return false; end if;
  for i in 1..length(p_value) loop
    v_digit := strpos(v_alphabet,substr(p_value,i,1))-1;
    if v_digit<0 then return false; end if;
    v_number := v_number*58+v_digit;
  end loop;
  while substr(p_value,v_zeros+1,1)='1' loop v_zeros:=v_zeros+1; end loop;
  while v_number>0 loop v_bytes:=v_bytes+1; v_number:=div(v_number,256); end loop;
  return v_zeros+v_bytes=p_width;
end $$;

create table finance.solana_custody (
  asset text primary key references finance.assets(code),
  genesis_hash text not null,
  treasury text not null check(finance.solana_base58(treasury,32) and treasury<>'11111111111111111111111111111111'),
  deposits_enabled boolean not null default false,
  withdrawals_enabled boolean not null default false,
  constraint custody_network_matches check ((asset='SOL' and genesis_hash='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d') or
    (asset='SOL_DEVNET' and genesis_hash='EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'))
);
alter table finance.solana_custody enable row level security;
revoke all on finance.solana_custody from public,anon,authenticated,service_role;

create function finance.guard_custody_binding() returns trigger language plpgsql set search_path = '' as $$
begin
  -- Rotation/reset needs a separate reviewed migration and reconciliation.
  if tg_op='DELETE' then raise exception 'custody_binding_immutable'; end if;
  if tg_op='UPDATE' and (new.asset,new.genesis_hash,new.treasury) is distinct from (old.asset,old.genesis_hash,old.treasury)
    then raise exception 'custody_binding_immutable'; end if;
  if tg_op='INSERT' and exists(select 1 from finance.solana_deposits where asset=new.asset and treasury<>new.treasury)
    then raise exception 'historical_treasury_mismatch'; end if;
  return new;
end $$;
create trigger guard_custody_binding before insert or update or delete on finance.solana_custody
  for each row execute function finance.guard_custody_binding();

alter table finance.solana_deposits add constraint deposit_identifiers_valid check (
  finance.solana_base58(signature,64) and finance.solana_base58(sender,32) and finance.solana_base58(treasury,32)
  and sender<>treasury and sender<>'11111111111111111111111111111111' and treasury<>'11111111111111111111111111111111'
);
alter table finance.withdrawals
  add constraint withdrawal_address_valid check(finance.solana_base58(address,32) and address<>'11111111111111111111111111111111'),
  add constraint withdrawal_evidence_valid check(
    (state in ('queued','cancelled') and signature is null and signed_transaction is null and last_valid_block_height is null) or
    (state in ('signed','confirmed') and signature is not null and finance.solana_base58(signature,64)
      and signed_transaction is not null and length(signed_transaction) between 1 and 2000
      and last_valid_block_height is not null and last_valid_block_height>0)
  );
create function finance.guard_withdrawal() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='DELETE' then raise exception 'withdrawal_immutable'; end if;
  if (new.id,new.user_id,new.asset,new.address,new.amount,new.created_at) is distinct from
    (old.id,old.user_id,old.asset,old.address,old.amount,old.created_at) then raise exception 'withdrawal_intent_immutable'; end if;
  if old.state in ('signed','confirmed') and (new.signature,new.signed_transaction,new.last_valid_block_height) is distinct from
    (old.signature,old.signed_transaction,old.last_valid_block_height) then raise exception 'signed_transaction_conflict'; end if;
  if new.state<>old.state and not ((old.state='queued' and new.state in ('signed','cancelled')) or (old.state='signed' and new.state='confirmed'))
    then raise exception 'invalid_withdrawal_transition'; end if;
  return new;
end $$;
create trigger guard_withdrawal before update or delete on finance.withdrawals
  for each row execute function finance.guard_withdrawal();

-- Supabase's Web3 subject is web3:solana:<address>. Use the provider-owned
-- identity key, never raw_user_meta_data, and hold the row against unlinking
-- until the financial command commits. No new browser access to auth tables.
create function finance.require_solana_identity(p_user uuid,p_address text) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from auth.identities where user_id=p_user and provider='web3'
    and provider_id='web3:solana:'||p_address for share;
  if not found then raise exception 'unverified_wallet'; end if;
end $$;

create function public.solana_custody_config(p_asset text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v finance.solana_custody;
begin
  select * into v from finance.solana_custody where asset=p_asset;
  if not found then raise exception 'custody_not_configured'; end if;
  return to_jsonb(v);
end $$;

create or replace function public.record_sol_deposit(p_signature text,p_asset text,p_user uuid,p_sender text,p_treasury text,p_amount bigint,p_slot bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_old finance.solana_deposits; v_tx uuid; v_config finance.solana_custody;
begin
  if not finance.solana_base58(p_signature,64) then raise exception 'invalid_deposit'; end if;
  perform pg_advisory_xact_lock(hashtextextended('deposit:'||p_signature,0));
  select * into v_old from finance.solana_deposits where signature=p_signature;
  if found then
    if (v_old.asset,v_old.user_id,v_old.sender,v_old.treasury,v_old.amount,v_old.slot) is distinct from
      (p_asset,p_user,p_sender,p_treasury,p_amount,p_slot) then raise exception 'deposit_conflict'; end if;
    return v_old.transfer_id;
  end if;
  if p_asset is null or p_asset not in ('SOL','SOL_DEVNET') or p_user is null
    or not finance.solana_base58(p_sender,32) or not finance.solana_base58(p_treasury,32)
    or p_sender=p_treasury or p_sender='11111111111111111111111111111111'
    or p_amount is null or p_amount<=0 or p_amount>9007199254740991
    or p_slot is null or p_slot<=0 or p_slot>9007199254740991 then raise exception 'invalid_deposit'; end if;
  select * into v_config from finance.solana_custody where asset=p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if not v_config.deposits_enabled then raise exception 'deposits_disabled'; end if;
  if p_treasury<>v_config.treasury then raise exception 'treasury_mismatch'; end if;
  perform finance.require_solana_identity(p_user,p_sender);
  -- Finalized chain evidence is still the restricted verifier's responsibility.
  v_tx := finance.post('deposit:'||p_signature,finance.account(p_asset,'clearing','onchain'),finance.account(p_asset,'user',p_user::text,p_user),p_amount,'deposit');
  insert into finance.solana_deposits(signature,asset,user_id,sender,treasury,amount,slot,transfer_id)
  values(p_signature,p_asset,p_user,p_sender,p_treasury,p_amount,p_slot,v_tx);
  return v_tx;
end $$;

create or replace function public.request_sol_withdrawal(p_id uuid,p_asset text,p_address text,p_amount bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=auth.uid(); v_old finance.withdrawals; v_config finance.solana_custody;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_id is null or p_asset is null or p_asset not in ('SOL','SOL_DEVNET') or not finance.solana_base58(p_address,32)
    or p_amount is null or p_amount<=0 then raise exception 'invalid_withdrawal'; end if;
  perform pg_advisory_xact_lock(hashtextextended('withdrawal:'||p_id,0));
  select * into v_old from finance.withdrawals where id=p_id;
  if found then
    if (v_old.user_id,v_old.asset,v_old.address,v_old.amount) is distinct from (v_user,p_asset,p_address,p_amount)
      then raise exception 'idempotency_conflict'; end if;
    return p_id;
  end if;
  select * into v_config from finance.solana_custody where asset=p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if not v_config.withdrawals_enabled then raise exception 'withdrawals_disabled'; end if;
  if p_address=v_config.treasury then raise exception 'unverified_wallet'; end if;
  perform finance.require_solana_identity(v_user,p_address);
  if not exists(select 1 from finance.solana_deposits where user_id=v_user and sender=p_address and asset=p_asset)
    then raise exception 'unverified_wallet'; end if;
  perform finance.post('reserve:'||p_id,finance.account(p_asset,'user',v_user::text,v_user),finance.account(p_asset,'withdrawal',p_id::text),p_amount,'withdrawal_reserved');
  insert into finance.withdrawals(id,user_id,asset,address,amount) values(p_id,v_user,p_asset,p_address,p_amount);
  return p_id;
end $$;

revoke all on function finance.solana_base58(text,integer),finance.guard_custody_binding(),finance.guard_withdrawal(),
  finance.require_solana_identity(uuid,text),public.solana_custody_config(text) from public,anon,authenticated,service_role;
grant execute on function public.solana_custody_config(text) to service_role;
commit;
