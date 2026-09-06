-- Forward-only constraints: abort on inconsistent existing data; never rewrite
-- financial history to make a migration pass. Existing RPC ACLs are retained.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table finance.assets add constraint asset_decimals_match check (
  (code='CREDITS' and decimals=0) or (code in ('SOL','SOL_DEVNET') and decimals=9)
);
alter table finance.accounts
  add constraint user_account_reference check (purpose<>'user' or reference=owner_id::text),
  add constraint accounts_id_asset_unique unique(id,asset);
alter table finance.transfers
  add constraint debit_asset_matches foreign key(debit_account,asset) references finance.accounts(id,asset),
  add constraint credit_asset_matches foreign key(credit_account,asset) references finance.accounts(id,asset),
  add constraint transfers_receipt_unique unique(id,asset,amount);
alter table finance.entries
  add constraint entry_transfer_matches foreign key(transfer_id,asset,amount) references finance.transfers(id,asset,amount),
  add constraint entries_user_asset_unique unique(battle_id,user_id,asset);
alter table finance.bonus_funding add constraint bonus_transfer_matches
  foreign key(transfer_id,asset,amount) references finance.transfers(id,asset,amount);
alter table finance.solana_deposits add constraint deposit_transfer_matches
  foreign key(transfer_id,asset,amount) references finance.transfers(id,asset,amount);
alter table finance.awards add constraint award_entry_asset_matches
  foreign key(battle_id,user_id,asset) references finance.entries(battle_id,user_id,asset);

create function finance.valid_prize_split(p_split integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(array_ndims(p_split)=1 and array_lower(p_split,1)=1
    and cardinality(p_split) between 1 and 100
    and not exists(select 1 from unnest(p_split) x where x is null or x<=0)
    and (select sum(x) from unnest(p_split) x)=10000, false)
$$;
alter table finance.battle_pools
  add constraint valid_prize_split check(finance.valid_prize_split(prize_bps)),
  add constraint pool_asset_matches foreign key(pool_account,asset) references finance.accounts(id,asset),
  add constraint bonus_asset_matches foreign key(bonus_account,asset) references finance.accounts(id,asset);

create function finance.guard_account_identity() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.id,new.asset,new.owner_id,new.purpose,new.reference) is distinct from
     (old.id,old.asset,old.owner_id,old.purpose,old.reference) then raise exception 'account_identity_immutable'; end if;
  return new;
end $$;
create trigger guard_account_identity before update on finance.accounts
  for each row execute function finance.guard_account_identity();

-- Composite FKs protect asset membership; also bind the role/reference of each
-- account. Account identity is immutable, so a validated pool cannot drift.
do $$ begin
  if exists(select 1 from finance.battle_pools p
    join finance.accounts a on a.id=p.pool_account join finance.accounts b on b.id=p.bonus_account
    where a.purpose<>'pool' or b.purpose<>'bonus' or a.reference<>p.battle_id::text or b.reference<>p.battle_id::text)
    then raise exception 'pool_account_mismatch'; end if;
end $$;
create or replace function finance.guard_pool_rules() returns trigger language plpgsql set search_path = '' as $$
declare v_battle uuid;
begin
  if tg_op='UPDATE' and (new.battle_id,new.asset,new.pool_account,new.bonus_account) is distinct from
    (old.battle_id,old.asset,old.pool_account,old.bonus_account) then raise exception 'pool_identity_immutable'; end if;
  v_battle := case when tg_op='DELETE' then old.battle_id else new.battle_id end;
  perform 1 from finance.battles where id=v_battle and state='draft' for update;
  if not found then raise exception 'pool_rules_locked'; end if;
  -- Funding is already a commitment to these economics, even before opening.
  if tg_op in ('UPDATE','DELETE') and exists(select 1 from finance.bonus_funding where battle_id=v_battle and asset=old.asset)
    then raise exception 'funded_pool_rules_locked'; end if;
  if tg_op<>'DELETE' and not exists(select 1 from finance.accounts a join finance.accounts b on b.id=new.bonus_account
    where a.id=new.pool_account and a.asset=new.asset and b.asset=new.asset
    and a.purpose='pool' and b.purpose='bonus' and a.reference=v_battle::text and b.reference=v_battle::text)
    then raise exception 'pool_account_mismatch'; end if;
  return case when tg_op='DELETE' then old else new end;
end $$;

-- A successful funding command can be retried after the battle opens/terminates.
-- Its original payload remains binding; only NEW funding requires a draft.
create or replace function public.fund_battle_bonus(p_battle uuid,p_asset text,p_sponsor uuid,p_amount bigint,p_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_state text; v_pool uuid; v_transfer uuid; v_old finance.bonus_funding;
begin
  if p_key is null or p_battle is null or p_asset is null or p_sponsor is null or p_amount is null or p_amount<=0
    then raise exception 'invalid_bonus_funding'; end if;
  select state into strict v_state from finance.battles where id=p_battle for update;
  perform pg_advisory_xact_lock(hashtextextended('bonus:'||p_key,0));
  select f.* into v_old from finance.bonus_funding f join finance.transfers t on t.id=f.transfer_id where t.operation_key='bonus:'||p_key;
  if found then
    if (v_old.battle_id,v_old.asset,v_old.sponsor_id,v_old.amount) is distinct from (p_battle,p_asset,p_sponsor,p_amount)
      then raise exception 'idempotency_conflict'; end if;
    return;
  end if;
  if v_state<>'draft' then raise exception 'battle_not_draft'; end if;
  select bonus_account into strict v_pool from finance.battle_pools where battle_id=p_battle and asset=p_asset;
  v_transfer := finance.post('bonus:'||p_key,finance.account(p_asset,'user',p_sponsor::text,p_sponsor),v_pool,p_amount,'bonus_funding');
  insert into finance.bonus_funding values(p_battle,p_asset,p_sponsor,p_amount,v_transfer);
end $$;
revoke all on function finance.valid_prize_split(integer[]),finance.guard_account_identity() from public,anon,authenticated,service_role;
commit;
