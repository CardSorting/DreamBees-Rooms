-- Storage checks are necessary framing/identity checks, not Ed25519 proof.
-- The restricted worker must cryptographically verify before persistence.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create function finance.solana_signature_bytes(p_signature text) returns bytea
language plpgsql immutable set search_path = '' as $$
declare alphabet constant text:='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  n numeric:=0; result bytea:=decode(repeat('00',64),'hex'); i integer;
begin
  if not finance.solana_base58(p_signature,64) then return null; end if;
  for i in 1..length(p_signature) loop n:=n*58+strpos(alphabet,substr(p_signature,i,1))-1; end loop;
  for i in reverse 63..0 loop
    result:=set_byte(result,i,mod(n,256)::integer); n:=div(n,256);
  end loop;
  return result;
end $$;

create function finance.solana_wire_matches(p_wire text,p_signature text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare wire bytea; sig bytea;
begin
  if p_wire is null or length(p_wire) not between 1 and 1644 then return false; end if;
  sig:=finance.solana_signature_bytes(p_signature);
  if sig is null or sig=decode(repeat('00',64),'hex') then return false; end if;
  begin wire:=decode(p_wire,'base64'); exception when others then return false; end;
  -- PostgreSQL inserts newlines while encoding base64; the persisted form may
  -- contain none. A one-signature envelope uses the canonical shortvec byte 1.
  if octet_length(wire) not between 134 and 1232 then return false; end if;
  return replace(encode(wire,'base64'),E'\n','')=p_wire
    and get_byte(wire,0)=1 and substring(wire from 2 for 64)=sig;
end $$;

-- Refuse incompatible history before adding the generated column. Never
-- normalize or replace bytes of a potentially broadcast financial intent.
do $$ begin
  if exists(select 1 from finance.withdrawals where state in ('signed','confirmed')
    and not finance.solana_wire_matches(signed_transaction,signature)) then raise exception 'historical_signed_wire_mismatch'; end if;
end $$;
alter table finance.withdrawals
  add constraint withdrawal_wire_matches_signature check(state not in ('signed','confirmed') or finance.solana_wire_matches(signed_transaction,signature)),
  add constraint withdrawal_safe_integers check(amount<=9007199254740991 and (last_valid_block_height is null or last_valid_block_height<=9007199254740991)),
  add column signed_transaction_hash text generated always as (encode(sha256(decode(signed_transaction,'base64')),'hex')) stored;

-- Preserve the minimal read model: recovery gets a digest, not raw transaction
-- bytes, claim credentials or a customer's authentication identifier.
create or replace function public.sol_withdrawal_status(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'asset',asset,'address',address,'amount',amount::text,
    'state',state,'signature',signature,'last_valid_block_height',last_valid_block_height::text,
    'signed_transaction_hash',signed_transaction_hash)
  from finance.withdrawals where id=p_id;
$$;
revoke all on function finance.solana_signature_bytes(text),finance.solana_wire_matches(text,text) from public,anon,authenticated,service_role;
commit;
