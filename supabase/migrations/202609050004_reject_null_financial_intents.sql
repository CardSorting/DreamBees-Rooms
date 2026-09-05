-- Harden existing contracts only; preserve function signatures, grants and economics.
-- CREATE OR REPLACE retains existing ACLs. Never reapply the historical migrations.
begin;

create or replace function finance.post(p_key text,p_debit uuid,p_credit uuid,p_amount bigint,p_kind text)
returns uuid language plpgsql set search_path = '' as $$
declare v_old finance.transfers; v_a finance.accounts; v_b finance.accounts; v_id uuid;
begin
  if p_key is null or length(p_key)=0 or p_debit is null or p_credit is null or p_kind is null or p_amount is null or p_amount <= 0 or p_debit = p_credit then raise exception 'invalid_transfer'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key,0));
  select * into v_old from finance.transfers where operation_key=p_key;
  if found then
    if v_old.debit_account is distinct from p_debit or v_old.credit_account is distinct from p_credit or v_old.amount is distinct from p_amount or v_old.kind is distinct from p_kind then
      raise exception 'idempotency_conflict';
    end if;
    return v_old.id;
  end if;
  perform id from finance.accounts where id in (p_debit,p_credit) order by id for update;
  select * into strict v_a from finance.accounts where id=p_debit;
  select * into strict v_b from finance.accounts where id=p_credit;
  if v_a.asset <> v_b.asset then raise exception 'asset_mismatch'; end if;
  if v_a.purpose <> 'clearing' and v_a.balance < p_amount then raise exception 'insufficient_funds'; end if;
  update finance.accounts set balance=balance-p_amount where id=p_debit;
  update finance.accounts set balance=balance+p_amount where id=p_credit;
  insert into finance.transfers(operation_key,asset,debit_account,credit_account,amount,kind)
  values(p_key,v_a.asset,p_debit,p_credit,p_amount,p_kind) returning id into v_id;
  return v_id;
end $$;

create or replace function public.create_battle(p_id uuid,p_slug text,p_title text,p_capacity integer,p_opens timestamptz,p_closes timestamptz,p_pools jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_bps integer[]; v_asset text;
begin
  if jsonb_typeof(p_pools) is distinct from 'array' then raise exception 'invalid_pools'; end if;
  if jsonb_array_length(p_pools) not between 1 and 3 then raise exception 'invalid_pools'; end if;
  insert into finance.battles(id,slug,title,capacity,opens_at,closes_at) values(p_id,p_slug,p_title,p_capacity,p_opens,p_closes);
  for v in select value from jsonb_array_elements(p_pools) loop
    if jsonb_typeof(v) is distinct from 'object' then raise exception 'invalid_pools'; end if;
    v_asset := v->>'asset';
    if jsonb_typeof(v->'prize_bps') is distinct from 'array' then raise exception 'invalid_prize_split'; end if;
    select array_agg(value::integer order by ord) into v_bps from jsonb_array_elements_text(v->'prize_bps') with ordinality t(value,ord);
    if coalesce(cardinality(v_bps),0) not between 1 and 100 or (select sum(x) from unnest(v_bps) x) <> 10000
      or exists(select 1 from unnest(v_bps) x where x is null or x <= 0) then raise exception 'invalid_prize_split'; end if;
    insert into finance.battle_pools values(p_id,v_asset,(v->>'entry_amount')::bigint,(v->>'fee_bps')::integer,v_bps,
      finance.account(v_asset,'pool',p_id::text),finance.account(v_asset,'bonus',p_id::text));
  end loop;
  return p_id;
end $$;

create or replace function public.open_battle(p_battle uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from finance.battles where id=p_battle and state='draft' for update;
  if not found then raise exception 'battle_not_draft'; end if;
  if not exists(select 1 from finance.battle_pools where battle_id=p_battle) then raise exception 'invalid_pools'; end if;
  if exists(select 1 from finance.battle_pools p join finance.assets a on a.code=p.asset where p.battle_id=p_battle and not a.entry_enabled)
    then raise exception 'asset_not_enabled'; end if;
  update finance.battles set state='open' where id=p_battle;
end $$;

create or replace function public.enter_battle(p_battle uuid,p_asset text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_battle finance.battles; v_pool finance.battle_pools; v_old finance.entries; v_id uuid; v_tx uuid;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select * into v_old from finance.entries where battle_id=p_battle and user_id=v_user;
  if found then
    if v_old.asset is distinct from p_asset then raise exception 'entry_asset_locked'; end if;
    return v_old.id;
  end if;
  if v_battle.state <> 'open' or now() < v_battle.opens_at or now() >= v_battle.closes_at then raise exception 'entry_closed'; end if;
  if (select count(*) from finance.entries where battle_id=p_battle) >= v_battle.capacity then raise exception 'battle_full'; end if;
  if not exists(select 1 from finance.assets where code=p_asset and entry_enabled) then raise exception 'asset_not_enabled'; end if;
  select * into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=p_asset;
  v_tx := finance.post('entry:'||p_battle||':'||v_user,finance.account(p_asset,'user',v_user::text,v_user),v_pool.pool_account,v_pool.entry_amount,'entry');
  insert into finance.entries(battle_id,asset,user_id,amount,transfer_id) values(p_battle,p_asset,v_user,v_pool.entry_amount,v_tx) returning id into v_id;
  return v_id;
end $$;

create or replace function public.settle_battle(p_battle uuid,p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_battle finance.battles; v_pool finance.battle_pools; v_winners uuid[]; v_count integer; v_total bigint;
  v_bonus bigint; v_fee bigint; v_net bigint; v_weight bigint; v_i integer; v_base bigint; v_extra bigint;
  v_base_left bigint; v_bonus_left bigint; v_user_account uuid; v_previous jsonb;
begin
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select results into v_previous from finance.settlements where battle_id=p_battle;
  if found then
    if v_previous is distinct from to_jsonb(p_ranked_users) then raise exception 'settlement_conflict'; end if;
    return;
  end if;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;
  v_count := coalesce(cardinality(p_ranked_users),0);
  if v_count = 0 or v_count <> (select count(*) from finance.entries where battle_id=p_battle)
    or v_count <> (select count(distinct x) from unnest(p_ranked_users) x)
    or exists(select 1 from unnest(p_ranked_users) x where not exists(select 1 from finance.entries where battle_id=p_battle and user_id=x))
    then raise exception 'invalid_results'; end if;
  insert into finance.results select p_battle,u,ord from unnest(p_ranked_users) with ordinality t(u,ord);
  for v_pool in select * from finance.battle_pools where battle_id=p_battle order by asset loop
    select balance into v_total from finance.accounts where id=v_pool.pool_account;
    select balance into v_bonus from finance.accounts where id=v_pool.bonus_account;
    select array_agg(user_id order by rank) into v_winners from (
      select r.user_id,r.rank from finance.results r join finance.entries e using(battle_id,user_id)
      where r.battle_id=p_battle and e.asset=v_pool.asset order by r.rank limit cardinality(v_pool.prize_bps)
    ) winners;
    if coalesce(cardinality(v_winners),0)=0 then
      -- No entrants for this asset: return its sponsor funding in full.
      for v_user_account,v_extra in select finance.account(v_pool.asset,'user',sponsor_id::text,sponsor_id),sum(amount)::bigint
        from finance.bonus_funding where battle_id=p_battle and asset=v_pool.asset group by sponsor_id loop
        perform finance.post('unused-bonus:'||p_battle||':'||v_user_account,v_pool.bonus_account,v_user_account,v_extra,'bonus_refund');
      end loop;
      continue;
    end if;
    v_fee := floor(v_total::numeric*v_pool.fee_bps/10000)::bigint;
    v_net := v_total-v_fee;
    if v_fee > 0 then perform finance.post('fee:'||p_battle||':'||v_pool.asset,v_pool.pool_account,finance.account(v_pool.asset,'fees','platform'),v_fee,'fee'); end if;
    select sum(x) into v_weight from unnest(v_pool.prize_bps[1:cardinality(v_winners)]) x;
    v_base_left := v_net; v_bonus_left := v_bonus;
    -- Pay lower ranks first, assigning all rounding remainder to first place.
    for v_i in reverse cardinality(v_winners)..1 loop
      if v_i = 1 then v_base := v_base_left; v_extra := v_bonus_left;
      else
        v_base := floor(v_net::numeric*v_pool.prize_bps[v_i]/v_weight)::bigint;
        v_extra := floor(v_bonus::numeric*v_pool.prize_bps[v_i]/v_weight)::bigint;
      end if;
      v_base_left := v_base_left-v_base; v_bonus_left := v_bonus_left-v_extra;
      v_user_account := finance.account(v_pool.asset,'user',v_winners[v_i]::text,v_winners[v_i]);
      if v_base > 0 then perform finance.post('prize:'||p_battle||':'||v_winners[v_i],v_pool.pool_account,v_user_account,v_base,'prize'); end if;
      if v_extra > 0 then perform finance.post('award-bonus:'||p_battle||':'||v_winners[v_i],v_pool.bonus_account,v_user_account,v_extra,'bonus'); end if;
      insert into finance.awards values(p_battle,v_winners[v_i],v_pool.asset,v_base,v_extra);
    end loop;
  end loop;
  insert into finance.settlements values(p_battle,to_jsonb(p_ranked_users),now());
  update finance.battles set state='settled' where id=p_battle;
end $$;

create or replace function public.record_sol_deposit(p_signature text,p_asset text,p_user uuid,p_sender text,p_treasury text,p_amount bigint,p_slot bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_old finance.solana_deposits; v_tx uuid;
begin
  if p_asset not in ('SOL','SOL_DEVNET') then raise exception 'invalid_asset'; end if;
  perform pg_advisory_xact_lock(hashtextextended('deposit:'||p_signature,0));
  select * into v_old from finance.solana_deposits where signature=p_signature;
  if found then
    if v_old.asset is distinct from p_asset or v_old.user_id is distinct from p_user or v_old.sender is distinct from p_sender or v_old.treasury is distinct from p_treasury or v_old.amount is distinct from p_amount or v_old.slot is distinct from p_slot then raise exception 'deposit_conflict'; end if;
    return v_old.transfer_id;
  end if;
  v_tx := finance.post('deposit:'||p_signature,finance.account(p_asset,'clearing','onchain'),finance.account(p_asset,'user',p_user::text,p_user),p_amount,'deposit');
  insert into finance.solana_deposits(signature,asset,user_id,sender,treasury,amount,slot,transfer_id)
  values(p_signature,p_asset,p_user,p_sender,p_treasury,p_amount,p_slot,v_tx);
  return v_tx;
end $$;

create or replace function public.request_sol_withdrawal(p_id uuid,p_asset text,p_address text,p_amount bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid:=auth.uid(); v_old finance.withdrawals;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_id is null or p_asset is null or p_address is null or p_asset not in ('SOL','SOL_DEVNET') or p_amount is null or p_amount<=0 then raise exception 'invalid_withdrawal'; end if;
  perform pg_advisory_xact_lock(hashtextextended('withdrawal:'||p_id,0));
  select * into v_old from finance.withdrawals where id=p_id;
  if found then
    if v_old.user_id is distinct from v_user or v_old.asset is distinct from p_asset or v_old.address is distinct from p_address or v_old.amount is distinct from p_amount then raise exception 'idempotency_conflict'; end if;
    return p_id;
  end if;
  if not exists(select 1 from finance.assets where code=p_asset and entry_enabled) then raise exception 'asset_not_enabled'; end if;
  -- Withdraw only to a source wallet previously verified for this account.
  if not exists(select 1 from finance.solana_deposits where user_id=v_user and sender=p_address and asset=p_asset) then raise exception 'unverified_wallet'; end if;
  perform finance.post('reserve:'||p_id,finance.account(p_asset,'user',v_user::text,v_user),finance.account(p_asset,'withdrawal',p_id::text),p_amount,'withdrawal_reserved');
  insert into finance.withdrawals(id,user_id,asset,address,amount) values(p_id,v_user,p_asset,p_address,p_amount);
  return p_id;
end $$;

create or replace function public.save_signed_withdrawal(p_id uuid,p_signature text,p_transaction text,p_last_valid_block_height bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v finance.withdrawals;
begin
  select * into strict v from finance.withdrawals where id=p_id for update;
  if v.state in ('signed','confirmed') then
    if v.signature is distinct from p_signature or v.signed_transaction is distinct from p_transaction or v.last_valid_block_height is distinct from p_last_valid_block_height then raise exception 'signed_transaction_conflict'; end if;
    return;
  end if;
  if v.state<>'queued' then raise exception 'withdrawal_not_queued'; end if;
  if p_signature is null or p_signature !~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$' or p_transaction is null or length(p_transaction) not between 1 and 2000
    or p_last_valid_block_height is null or p_last_valid_block_height<=0 then raise exception 'invalid_signed_transaction'; end if;
  update finance.withdrawals set state='signed',signature=p_signature,signed_transaction=p_transaction,last_valid_block_height=p_last_valid_block_height where id=p_id;
end $$;

commit;
