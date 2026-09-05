begin;

-- Private, asset-isolated, double-entry transfers. No browser writes to money tables.
create schema finance;
revoke all on schema finance from public, anon, authenticated;

create table finance.assets (
  code text primary key check (code in ('CREDITS', 'SOL_DEVNET', 'SOL')),
  decimals smallint not null check (decimals between 0 and 9),
  entry_enabled boolean not null default false
);
insert into finance.assets values ('CREDITS',0,true), ('SOL_DEVNET',9,false), ('SOL',9,false);

create table finance.accounts (
  id uuid primary key default gen_random_uuid(),
  asset text not null references finance.assets(code),
  owner_id uuid references auth.users(id),
  purpose text not null check (purpose in ('user','pool','bonus','fees','clearing','withdrawal')),
  reference text not null,
  balance bigint not null default 0,
  unique(asset,purpose,reference),
  check (balance >= 0 or purpose = 'clearing'),
  check ((purpose = 'user') = (owner_id is not null))
);
create index accounts_owner_idx on finance.accounts(owner_id) where owner_id is not null;

create table finance.transfers (
  id uuid primary key default gen_random_uuid(),
  operation_key text not null unique check (length(operation_key) between 1 and 200),
  asset text not null references finance.assets(code),
  debit_account uuid not null references finance.accounts(id),
  credit_account uuid not null references finance.accounts(id),
  amount bigint not null check (amount > 0),
  kind text not null,
  created_at timestamptz not null default now(),
  check (debit_account <> credit_account)
);
create index transfers_debit_idx on finance.transfers(debit_account,created_at desc);
create index transfers_credit_idx on finance.transfers(credit_account,created_at desc);

create table finance.battles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,80}$'),
  title text not null check (length(title) between 1 and 120),
  state text not null default 'draft' check (state in ('draft','open','locked','settled','cancelled')),
  capacity integer not null check (capacity between 2 and 1000),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  rules_version integer not null default 1,
  created_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create table finance.battle_pools (
  battle_id uuid not null references finance.battles(id),
  asset text not null references finance.assets(code),
  entry_amount bigint not null check (entry_amount > 0),
  fee_bps integer not null check (fee_bps between 0 and 10000),
  prize_bps integer[] not null,
  pool_account uuid not null references finance.accounts(id),
  bonus_account uuid not null references finance.accounts(id),
  primary key(battle_id,asset)
);
create table finance.entries (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null,
  asset text not null,
  user_id uuid not null references auth.users(id),
  amount bigint not null check(amount > 0),
  transfer_id uuid not null unique references finance.transfers(id),
  created_at timestamptz not null default now(),
  unique(battle_id,user_id),
  foreign key(battle_id,asset) references finance.battle_pools(battle_id,asset)
);
create index entries_user_idx on finance.entries(user_id,created_at desc);
create table finance.results (
  battle_id uuid not null references finance.battles(id),
  user_id uuid not null references auth.users(id),
  rank integer not null check(rank > 0),
  primary key(battle_id,user_id), unique(battle_id,rank),
  foreign key(battle_id,user_id) references finance.entries(battle_id,user_id)
);
create table finance.settlements (
  battle_id uuid primary key references finance.battles(id),
  results jsonb not null,
  created_at timestamptz not null default now()
);
create table finance.awards (
  battle_id uuid not null,
  user_id uuid not null,
  asset text not null,
  base_amount bigint not null check(base_amount >= 0),
  bonus_amount bigint not null check(bonus_amount >= 0),
  primary key(battle_id,user_id),
  foreign key(battle_id,user_id) references finance.entries(battle_id,user_id)
);
create table finance.bonus_funding (
  battle_id uuid not null,
  asset text not null,
  sponsor_id uuid not null references auth.users(id),
  amount bigint not null check(amount > 0),
  transfer_id uuid primary key references finance.transfers(id),
  foreign key(battle_id,asset) references finance.battle_pools(battle_id,asset)
);

create table finance.solana_deposits (
  signature text primary key check(signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  asset text not null check(asset in ('SOL','SOL_DEVNET')),
  user_id uuid not null references auth.users(id),
  sender text not null check(sender ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  treasury text not null check(treasury ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  amount bigint not null check(amount > 0),
  slot bigint not null check(slot > 0),
  transfer_id uuid not null unique references finance.transfers(id),
  created_at timestamptz not null default now()
);
create table finance.withdrawals (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  asset text not null check(asset in ('SOL','SOL_DEVNET')),
  address text not null check(address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  amount bigint not null check(amount > 0),
  state text not null default 'queued' check(state in ('queued','signed','confirmed','cancelled')),
  signature text unique,
  signed_transaction text,
  last_valid_block_height bigint,
  created_at timestamptz not null default now(),
  check (state not in ('signed','confirmed') or (signature is not null and signed_transaction is not null))
);
create index withdrawals_queue_idx on finance.withdrawals(created_at) where state in ('queued','signed');

create function finance.account(p_asset text,p_purpose text,p_reference text,p_owner uuid default null)
returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  insert into finance.accounts(asset,purpose,reference,owner_id) values(p_asset,p_purpose,p_reference,p_owner)
  on conflict(asset,purpose,reference) do nothing;
  select id into strict v_id from finance.accounts where asset=p_asset and purpose=p_purpose and reference=p_reference;
  return v_id;
end $$;

create function finance.post(p_key text,p_debit uuid,p_credit uuid,p_amount bigint,p_kind text)
returns uuid language plpgsql set search_path = '' as $$
declare v_old finance.transfers; v_a finance.accounts; v_b finance.accounts; v_id uuid;
begin
  if p_amount is null or p_amount <= 0 or p_debit = p_credit then raise exception 'invalid_transfer'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key,0));
  select * into v_old from finance.transfers where operation_key=p_key;
  if found then
    if v_old.debit_account <> p_debit or v_old.credit_account <> p_credit or v_old.amount <> p_amount or v_old.kind <> p_kind then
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

create function finance.immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'append_only_record'; end $$;
create trigger immutable_transfers before update or delete on finance.transfers for each row execute function finance.immutable();
create trigger immutable_entries before update or delete on finance.entries for each row execute function finance.immutable();
create trigger immutable_results before update or delete on finance.results for each row execute function finance.immutable();
create trigger immutable_awards before update or delete on finance.awards for each row execute function finance.immutable();
create trigger immutable_settlements before update or delete on finance.settlements for each row execute function finance.immutable();

-- Trusted operator functions are granted ONLY to service_role below.
create function public.create_battle(p_id uuid,p_slug text,p_title text,p_capacity integer,p_opens timestamptz,p_closes timestamptz,p_pools jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_bps integer[]; v_asset text;
begin
  if jsonb_typeof(p_pools) <> 'array' or jsonb_array_length(p_pools) not between 1 and 3 then raise exception 'invalid_pools'; end if;
  insert into finance.battles(id,slug,title,capacity,opens_at,closes_at) values(p_id,p_slug,p_title,p_capacity,p_opens,p_closes);
  for v in select value from jsonb_array_elements(p_pools) loop
    v_asset := v->>'asset';
    select array_agg(value::integer order by ord) into v_bps from jsonb_array_elements_text(v->'prize_bps') with ordinality t(value,ord);
    if coalesce(cardinality(v_bps),0) not between 1 and 100 or (select sum(x) from unnest(v_bps) x) <> 10000
      or exists(select 1 from unnest(v_bps) x where x <= 0) then raise exception 'invalid_prize_split'; end if;
    insert into finance.battle_pools values(p_id,v_asset,(v->>'entry_amount')::bigint,(v->>'fee_bps')::integer,v_bps,
      finance.account(v_asset,'pool',p_id::text),finance.account(v_asset,'bonus',p_id::text));
  end loop;
  return p_id;
end $$;

create function public.fund_battle_bonus(p_battle uuid,p_asset text,p_sponsor uuid,p_amount bigint,p_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_pool uuid; v_transfer uuid;
begin
  perform 1 from finance.battles where id=p_battle and state='draft' for update;
  if not found then raise exception 'battle_not_draft'; end if;
  select bonus_account into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=p_asset;
  v_transfer := finance.post('bonus:'||p_key,finance.account(p_asset,'user',p_sponsor::text,p_sponsor),v_pool,p_amount,'bonus_funding');
  insert into finance.bonus_funding values(p_battle,p_asset,p_sponsor,p_amount,v_transfer) on conflict do nothing;
end $$;

create function public.open_battle(p_battle uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from finance.battles where id=p_battle and state='draft' for update;
  if not found then raise exception 'battle_not_draft'; end if;
  if exists(select 1 from finance.battle_pools p join finance.assets a on a.code=p.asset where p.battle_id=p_battle and not a.entry_enabled)
    then raise exception 'asset_not_enabled'; end if;
  update finance.battles set state='open' where id=p_battle;
end $$;

create function public.enter_battle(p_battle uuid,p_asset text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_battle finance.battles; v_pool finance.battle_pools; v_old finance.entries; v_id uuid; v_tx uuid;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select * into v_old from finance.entries where battle_id=p_battle and user_id=v_user;
  if found then
    if v_old.asset <> p_asset then raise exception 'entry_asset_locked'; end if;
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

create function public.lock_battle(p_battle uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update finance.battles set state='locked' where id=p_battle and state='open';
  if not found then raise exception 'battle_not_open'; end if;
end $$;

-- Full authoritative rankings are required. Each asset uses its own eligible
-- finishers. A shorter field renormalizes the configured positive rank weights.
-- Integer dust goes to the highest eligible finisher; no funds disappear.
create function public.settle_battle(p_battle uuid,p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_battle finance.battles; v_pool finance.battle_pools; v_winners uuid[]; v_count integer; v_total bigint;
  v_bonus bigint; v_fee bigint; v_net bigint; v_weight bigint; v_i integer; v_base bigint; v_extra bigint;
  v_base_left bigint; v_bonus_left bigint; v_user_account uuid; v_previous jsonb;
begin
  select * into strict v_battle from finance.battles where id=p_battle for update;
  select results into v_previous from finance.settlements where battle_id=p_battle;
  if found then
    if v_previous <> to_jsonb(p_ranked_users) then raise exception 'settlement_conflict'; end if;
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

create function public.cancel_battle(p_battle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_battle finance.battles; v_entry finance.entries; v_fund finance.bonus_funding; v_pool finance.battle_pools;
begin
  select * into strict v_battle from finance.battles where id=p_battle for update;
  if v_battle.state='cancelled' then return; end if;
  if v_battle.state='settled' then raise exception 'already_settled'; end if;
  for v_entry in select * from finance.entries where battle_id=p_battle order by user_id loop
    select * into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=v_entry.asset;
    perform finance.post('refund:'||v_entry.id,v_pool.pool_account,finance.account(v_entry.asset,'user',v_entry.user_id::text,v_entry.user_id),v_entry.amount,'refund');
  end loop;
  for v_fund in select * from finance.bonus_funding where battle_id=p_battle order by transfer_id loop
    select * into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=v_fund.asset;
    perform finance.post('bonus-refund:'||v_fund.transfer_id,v_pool.bonus_account,finance.account(v_fund.asset,'user',v_fund.sponsor_id::text,v_fund.sponsor_id),v_fund.amount,'bonus_refund');
  end loop;
  update finance.battles set state='cancelled' where id=p_battle;
end $$;

create function public.grant_credits(p_user uuid,p_amount bigint,p_reference uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return finance.post('credit-grant:'||p_reference,finance.account('CREDITS','clearing','issuance'),finance.account('CREDITS','user',p_user::text,p_user),p_amount,'credit_grant');
end $$;

-- Call only AFTER an operator verifies a finalized, successful System transfer
-- on the exact network, signer ownership, treasury destination and lamports.
create function public.record_sol_deposit(p_signature text,p_asset text,p_user uuid,p_sender text,p_treasury text,p_amount bigint,p_slot bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_old finance.solana_deposits; v_tx uuid;
begin
  if p_asset not in ('SOL','SOL_DEVNET') then raise exception 'invalid_asset'; end if;
  perform pg_advisory_xact_lock(hashtextextended('deposit:'||p_signature,0));
  select * into v_old from finance.solana_deposits where signature=p_signature;
  if found then
    if v_old.asset<>p_asset or v_old.user_id<>p_user or v_old.sender<>p_sender or v_old.treasury<>p_treasury or v_old.amount<>p_amount or v_old.slot<>p_slot then raise exception 'deposit_conflict'; end if;
    return v_old.transfer_id;
  end if;
  v_tx := finance.post('deposit:'||p_signature,finance.account(p_asset,'clearing','onchain'),finance.account(p_asset,'user',p_user::text,p_user),p_amount,'deposit');
  insert into finance.solana_deposits(signature,asset,user_id,sender,treasury,amount,slot,transfer_id)
  values(p_signature,p_asset,p_user,p_sender,p_treasury,p_amount,p_slot,v_tx);
  return v_tx;
end $$;

create function public.wallet_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_balances jsonb; v_activity jsonb;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  select jsonb_agg(jsonb_build_object('asset',a.code,'decimals',a.decimals,'available',coalesce(w.balance,0)::text,'entry_enabled',a.entry_enabled) order by a.code)
    into v_balances from finance.assets a left join finance.accounts w on w.asset=a.code and w.owner_id=v_user and w.purpose='user';
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_activity from (
    select x.id,x.asset,x.amount::text,x.kind,x.created_at,(c.owner_id=v_user) as incoming
    from finance.transfers x join finance.accounts d on d.id=x.debit_account join finance.accounts c on c.id=x.credit_account
    where d.owner_id=v_user or c.owner_id=v_user order by x.created_at desc,x.id limit 50
  ) t;
  return jsonb_build_object('balances',v_balances,'activity',v_activity);
end $$;

create function public.battle_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(b)), '[]'::jsonb) from (
    select r.id,r.slug,r.title,r.state,r.capacity,r.opens_at,r.closes_at,
      (select count(*) from finance.entries e where e.battle_id=r.id) as entrants,
      (select e.asset from finance.entries e where e.battle_id=r.id and e.user_id=auth.uid()) as entered_asset,
      (select jsonb_agg(jsonb_build_object('asset',p.asset,'entry_amount',p.entry_amount::text,'fee_bps',p.fee_bps,'prize_bps',p.prize_bps,
         'pool',a.balance::text,'bonus',s.balance::text,'enabled',t.entry_enabled) order by p.asset)
       from finance.battle_pools p join finance.accounts a on a.id=p.pool_account join finance.accounts s on s.id=p.bonus_account
       join finance.assets t on t.code=p.asset where p.battle_id=r.id) as pools
    from finance.battles r where r.state in ('open','locked') order by r.opens_at,r.id limit 50
  ) b;
$$;

-- Defense in depth: all tables use RLS without client policies. Access is through
-- narrow RPCs which derive ownership from auth.uid(), never a client user ID.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname='finance' loop
    execute format('alter table finance.%I enable row level security',t.tablename);
  end loop;
end $$;
revoke all on all tables in schema finance from public,anon,authenticated,service_role;
revoke all on all functions in schema finance from public,anon,authenticated,service_role;
revoke all on function public.create_battle(uuid,text,text,integer,timestamptz,timestamptz,jsonb),
  public.fund_battle_bonus(uuid,text,uuid,bigint,uuid), public.open_battle(uuid),public.enter_battle(uuid,text),
  public.lock_battle(uuid),public.settle_battle(uuid,uuid[]),public.cancel_battle(uuid),
  public.grant_credits(uuid,bigint,uuid),public.record_sol_deposit(text,text,uuid,text,text,bigint,bigint),
  public.wallet_summary(),public.battle_catalog() from public,anon,authenticated;
grant execute on function public.create_battle(uuid,text,text,integer,timestamptz,timestamptz,jsonb),
  public.fund_battle_bonus(uuid,text,uuid,bigint,uuid),public.open_battle(uuid),public.lock_battle(uuid),
  public.settle_battle(uuid,uuid[]),public.cancel_battle(uuid),public.grant_credits(uuid,bigint,uuid),
  public.record_sol_deposit(text,text,uuid,text,text,bigint,bigint) to service_role;
grant execute on function public.enter_battle(uuid,text),public.wallet_summary() to authenticated;
grant execute on function public.battle_catalog() to anon,authenticated;

commit;
