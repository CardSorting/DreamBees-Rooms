-- 202609060028_protocol_revenue_waterfall_and_fee_sweeper.sql
-- Implements institutional fee distribution policies, waterfall revenue splitter,
-- creator royalties, and 4-Phantom hot wallet protocol fee sweeping outbox integration.

-- 1. Extend finance.solana_custody with 4 separate Phantom hot wallet destinations and operating buffer
alter table finance.solana_custody
  add column if not exists operator_destination text check (operator_destination is null or (finance.solana_base58(operator_destination, 32) and operator_destination <> '11111111111111111111111111111111')),
  add column if not exists creator_destination text check (creator_destination is null or (finance.solana_base58(creator_destination, 32) and creator_destination <> '11111111111111111111111111111111')),
  add column if not exists compute_destination text check (compute_destination is null or (finance.solana_base58(compute_destination, 32) and compute_destination <> '11111111111111111111111111111111')),
  add column if not exists insurance_destination text check (insurance_destination is null or (finance.solana_base58(insurance_destination, 32) and insurance_destination <> '11111111111111111111111111111111')),
  add column if not exists auto_sweep_threshold bigint not null default 100000000 check (auto_sweep_threshold > 0),
  add column if not exists min_treasury_buffer bigint not null default 50000000 check (min_treasury_buffer >= 0);

-- Seed the 4 verified Phantom Hot Wallet testing destinations
update finance.solana_custody
set operator_destination = '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb',
    creator_destination = '5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9',
    compute_destination = 'HnkjwrUBdVjaXRAUJyh6L2k2KNPiYFJy5BRh5Kov3pVS',
    insurance_destination = 'FiDUzjq8fUBfx3QKebgYXiDdYaovsPxeVawEpSK5iGPb',
    min_treasury_buffer = 50000000
where asset in ('SOL', 'SOL_DEVNET');

-- Recreate get_solana_custody_relational & solana_custody_config to expose destinations and threshold
drop function if exists public.solana_custody_config(text);
drop function if exists finance.get_solana_custody_relational(text) cascade;

create or replace function finance.get_solana_custody_relational(p_asset text)
returns table (
  asset text,
  genesis_hash text,
  treasury text,
  deposits_enabled boolean,
  withdrawals_enabled boolean,
  processing_enabled boolean,
  operator_destination text,
  creator_destination text,
  compute_destination text,
  insurance_destination text,
  auto_sweep_threshold bigint,
  min_treasury_buffer bigint
)
language sql stable security definer set search_path = '' as $$
  select asset, genesis_hash, treasury, deposits_enabled, withdrawals_enabled, processing_enabled,
         operator_destination, creator_destination, compute_destination, insurance_destination,
         auto_sweep_threshold, min_treasury_buffer
  from finance.solana_custody
  where asset = p_asset;
$$;

create or replace function public.solana_custody_config(p_asset text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
begin
  select * into r from finance.get_solana_custody_relational(p_asset);
  if not found or r.asset is null then
    raise exception 'custody_not_configured';
  end if;
  return jsonb_build_object(
    'asset', r.asset,
    'genesis_hash', r.genesis_hash,
    'treasury', r.treasury,
    'deposits_enabled', r.deposits_enabled,
    'withdrawals_enabled', r.withdrawals_enabled,
    'processing_enabled', r.processing_enabled,
    'operator_destination', r.operator_destination,
    'creator_destination', r.creator_destination,
    'compute_destination', r.compute_destination,
    'insurance_destination', r.insurance_destination,
    'auto_sweep_threshold', r.auto_sweep_threshold,
    'min_treasury_buffer', r.min_treasury_buffer
  );
end $$;

revoke all on function finance.get_solana_custody_relational(text) from public, anon, authenticated;
grant execute on function finance.get_solana_custody_relational(text) to service_role;

revoke all on function public.solana_custody_config(text) from public, anon, authenticated;
grant execute on function public.solana_custody_config(text) to service_role;

-- 2. Link battles to optional creator / host and room
alter table finance.battles
  add column if not exists creator_id uuid references auth.users(id),
  add column if not exists room_id text;

-- 3. Fee Distribution Policies Table
create table if not exists finance.fee_distribution_policies (
  asset text primary key references finance.assets(code),
  operator_bps integer not null default 5000 check (operator_bps between 0 and 10000),
  creator_bps integer not null default 2500 check (creator_bps between 0 and 10000),
  compute_bps integer not null default 1500 check (compute_bps between 0 and 10000),
  insurance_bps integer not null default 1000 check (insurance_bps between 0 and 10000),
  auto_sweep_threshold bigint not null default 100000000 check (auto_sweep_threshold > 0),
  min_sweep_interval interval not null default '5 minutes'::interval,
  last_sweep_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint valid_waterfall_shares check (operator_bps + creator_bps + compute_bps + insurance_bps = 10000)
);

alter table finance.fee_distribution_policies
  add column if not exists min_sweep_interval interval not null default '5 minutes'::interval,
  add column if not exists last_sweep_at timestamptz;

-- Seed initial waterfall policies for supported assets (50/25/15/10)
insert into finance.fee_distribution_policies (asset, operator_bps, creator_bps, compute_bps, insurance_bps, auto_sweep_threshold)
values
  ('SOL_DEVNET', 5000, 2500, 1500, 1000, 100000000), -- 50% operator, 25% creator, 15% compute, 10% insurance
  ('SOL',        5000, 2500, 1500, 1000, 1000000000), -- 1 SOL threshold on mainnet
  ('CREDITS',    5000, 2500, 1500, 1000, 10000)
on conflict (asset) do nothing;

-- 4. Enable is_sweep flag and allow null user_id on finance.withdrawals for platform sweeps
alter table finance.withdrawals
  add column if not exists is_sweep boolean not null default false,
  add column if not exists target_pool text default 'operator_profit',
  add column if not exists batch_id uuid;

alter table finance.withdrawals
  alter column user_id drop not null;

alter table finance.withdrawals drop constraint if exists withdrawal_user_sweep_check;
alter table finance.withdrawals add constraint withdrawal_user_sweep_check check (
  (is_sweep = false and user_id is not null) or
  (is_sweep = true)
);

-- 5. Audit Log Table for Protocol Fee Sweeps across the 4 Phantom Wallets
create table if not exists finance.fee_sweeps (
  id uuid primary key default gen_random_uuid(),
  withdrawal_id uuid not null unique references finance.withdrawals(id),
  batch_id uuid default gen_random_uuid(),
  asset text not null references finance.assets(code),
  amount bigint not null check (amount > 0),
  destination text not null check (finance.solana_base58(destination, 32)),
  source_purpose text not null default 'operator_profit' check (source_purpose in ('operator_profit', 'creator_royalties', 'compute_gas', 'insurance_reserve', 'platform')),
  status text not null default 'queued' check (status in ('queued', 'signed', 'confirmed', 'cancelled')),
  signature text unique,
  created_at timestamptz not null default clock_timestamp(),
  confirmed_at timestamptz
);

alter table finance.fee_sweeps
  add column if not exists batch_id uuid default gen_random_uuid();

create index if not exists fee_sweeps_asset_idx on finance.fee_sweeps(asset, created_at desc);
create index if not exists fee_sweeps_batch_idx on finance.fee_sweeps(batch_id);

-- 6. Upgrade finance.withdrawal_receipt_valid to authoritatively recognize fee sweeps for all 4 pools
create or replace function finance.withdrawal_receipt_valid(w finance.withdrawals) returns boolean
language sql stable set search_path = '' as $$
  select case
    when coalesce(w.is_sweep, false) = true then
      exists(select 1 from finance.accounts a
        join finance.accounts r on r.asset = w.asset and r.purpose = 'withdrawal' and r.reference = w.id::text
        join finance.transfers t on t.operation_key = 'reserve:' || w.id
        where a.asset = w.asset and a.purpose = 'fees' and a.reference in ('operator_profit', 'creator_royalties', 'compute_gas', 'insurance_reserve', 'platform')
        and finance.transfer_matches(t.id, w.asset, w.amount, 'fee_sweep_reserved', 'reserve:' || w.id, a.id, r.id)
        and r.balance = case when w.state in ('queued', 'signed') then w.amount else 0 end
        and (w.state in ('queued', 'signed') or exists(
          select 1 from finance.transfers x join finance.accounts c on c.id = x.credit_account
          where finance.transfer_matches(x.id, w.asset, w.amount,
            case when w.state = 'confirmed' then 'withdrawal_confirmed' else 'fee_sweep_refund' end,
            case when w.state = 'confirmed' then 'withdrawn:' || w.id else 'withdrawal-refund:' || w.id end, r.id, c.id)
          and ((w.state = 'confirmed' and c.asset = w.asset and c.purpose = 'clearing' and c.reference = 'onchain')
            or (w.state = 'cancelled' and c.id = a.id))
        )))
    else
      exists(select 1 from finance.accounts a
        join finance.accounts r on r.asset = w.asset and r.purpose = 'withdrawal' and r.reference = w.id::text
        join finance.transfers t on t.operation_key = 'reserve:' || w.id
        where a.asset = w.asset and a.purpose = 'user' and a.owner_id = w.user_id
        and finance.transfer_matches(t.id, w.asset, w.amount, 'withdrawal_reserved', 'reserve:' || w.id, a.id, r.id)
        and r.balance = case when w.state in ('queued', 'signed') then w.amount else 0 end
        and (w.state in ('queued', 'signed') or exists(
          select 1 from finance.transfers x join finance.accounts c on c.id = x.credit_account
          where finance.transfer_matches(x.id, w.asset, w.amount,
            case when w.state = 'confirmed' then 'withdrawal_confirmed' else 'withdrawal_refund' end,
            case when w.state = 'confirmed' then 'withdrawn:' || w.id else 'withdrawal-refund:' || w.id end, r.id, c.id)
          and ((w.state = 'confirmed' and c.asset = w.asset and c.purpose = 'clearing' and c.reference = 'onchain')
            or (w.state = 'cancelled' and c.id = a.id))
        )))
  end;
$$;

-- 7. Update finance.cancel_unsigned_withdrawal to support sweeping refunds to appropriate pool
create or replace function finance.cancel_unsigned_withdrawal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v finance.withdrawals;
  v_pool text;
begin
  select * into strict v from finance.withdrawals where id = p_id for update;
  if v.state = 'cancelled' then return; end if;
  if v.state <> 'queued' then raise exception 'signed_withdrawal_requires_reconciliation'; end if;
  if v.lease_until > clock_timestamp() then raise exception 'withdrawal_lease_active'; end if;

  if coalesce(v.is_sweep, false) = true then
    v_pool := coalesce(v.target_pool, 'operator_profit');
    perform finance.post(
      'withdrawal-refund:' || p_id,
      finance.account(v.asset, 'withdrawal', p_id::text),
      finance.account(v.asset, 'fees', v_pool),
      v.amount,
      'fee_sweep_refund'
    );
    update finance.fee_sweeps set status = 'cancelled' where withdrawal_id = p_id;
  else
    perform finance.post(
      'withdrawal-refund:' || p_id,
      finance.account(v.asset, 'withdrawal', p_id::text),
      finance.account(v.asset, 'user', v.user_id::text, v.user_id),
      v.amount,
      'withdrawal_refund'
    );
  end if;

  update finance.withdrawals
  set state = 'cancelled', lease_token = null, lease_worker = null, lease_until = null
  where id = p_id;
end $$;

-- 8. Waterfall Revenue Splitter Stored Procedure
-- Sweeps unallocated platform fees into the 4 sub-pools:
-- - Operator Profit (50%) -> for Phantom Wallet 1
-- - Creator Royalties (25%) -> for creator personal balance or Phantom Wallet 2
-- - AI Compute Gas (15%) -> for Phantom Wallet 3
-- - Solvency Buffer (10%) -> for Phantom Wallet 4
create or replace function finance.distribute_platform_fees(
  p_asset text,
  p_battle uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_policy finance.fee_distribution_policies;
  v_acc_plat uuid;
  v_unallocated bigint;
  v_creator_id uuid := null;
  v_creator_share bigint := 0;
  v_operator_share bigint := 0;
  v_compute_share bigint := 0;
  v_insurance_share bigint := 0;
  v_acc_op uuid;
  v_acc_comp uuid;
  v_acc_ins uuid;
  v_acc_creator uuid;
  v_tx_op uuid;
  v_tx_cr uuid;
  v_tx_comp uuid;
  v_tx_ins uuid;
  v_dist_key text;
begin
  if p_asset is null or p_asset not in ('SOL', 'SOL_DEVNET', 'CREDITS') then
    raise exception 'invalid_asset';
  end if;

  -- Load waterfall policy
  select * into v_policy from finance.fee_distribution_policies where asset = p_asset;
  if not found then
    insert into finance.fee_distribution_policies(asset) values(p_asset) returning * into v_policy;
  end if;

  -- Locate unallocated fees account
  v_acc_plat := finance.account(p_asset, 'fees', 'platform');
  select balance into v_unallocated from finance.accounts where id = v_acc_plat for update;

  if coalesce(v_unallocated, 0) <= 0 then
    return jsonb_build_object(
      'status', 'zero_balance',
      'asset', p_asset,
      'distributed', 0
    );
  end if;

  -- Check if battle has an associated creator
  if p_battle is not null then
    select creator_id into v_creator_id from finance.battles where id = p_battle;
  end if;

  -- Calculate waterfall portions
  v_operator_share := floor((v_unallocated::numeric * v_policy.operator_bps::numeric) / 10000)::bigint;
  v_creator_share := floor((v_unallocated::numeric * v_policy.creator_bps::numeric) / 10000)::bigint;
  v_compute_share := floor((v_unallocated::numeric * v_policy.compute_bps::numeric) / 10000)::bigint;
  v_insurance_share := v_unallocated - v_operator_share - v_creator_share - v_compute_share; -- absorbs rounding dust

  v_dist_key := p_asset || ':' || clock_timestamp()::text || ':' || gen_random_uuid()::text;

  -- Target sub-accounts
  v_acc_op := finance.account(p_asset, 'fees', 'operator_profit');
  v_acc_comp := finance.account(p_asset, 'fees', 'compute_gas');
  v_acc_ins := finance.account(p_asset, 'fees', 'insurance_reserve');

  if v_operator_share > 0 then
    v_tx_op := finance.post(
      'split:op:' || v_dist_key,
      v_acc_plat,
      v_acc_op,
      v_operator_share,
      'fee_waterfall_operator'
    );
  end if;

  if v_creator_share > 0 then
    if v_creator_id is not null then
      -- If match has an explicit host creator, credit their personal user account directly
      v_acc_creator := finance.account(p_asset, 'user', v_creator_id::text, v_creator_id);
      v_tx_cr := finance.post(
        'split:cr:' || v_dist_key,
        v_acc_plat,
        v_acc_creator,
        v_creator_share,
        'fee_waterfall_creator'
      );
    else
      -- Otherwise credit the platform creator royalty fee pool for Phantom Wallet #2
      v_acc_creator := finance.account(p_asset, 'fees', 'creator_royalties');
      v_tx_cr := finance.post(
        'split:cr:' || v_dist_key,
        v_acc_plat,
        v_acc_creator,
        v_creator_share,
        'fee_waterfall_creator'
      );
    end if;
  end if;

  if v_compute_share > 0 then
    v_tx_comp := finance.post(
      'split:comp:' || v_dist_key,
      v_acc_plat,
      v_acc_comp,
      v_compute_share,
      'fee_waterfall_compute'
    );
  end if;

  if v_insurance_share > 0 then
    v_tx_ins := finance.post(
      'split:ins:' || v_dist_key,
      v_acc_plat,
      v_acc_ins,
      v_insurance_share,
      'fee_waterfall_insurance'
    );
  end if;

  return jsonb_build_object(
    'status', 'success',
    'asset', p_asset,
    'total_distributed', v_unallocated,
    'operator_share', v_operator_share,
    'creator_share', v_creator_share,
    'creator_id', v_creator_id,
    'compute_share', v_compute_share,
    'insurance_share', v_insurance_share
  );
end $$;

-- 9. Authoritative Operator Protocol Fee Sweep Procedure (Hardened with Gas Buffer & Interval Guards)
drop function if exists finance.request_protocol_fee_sweep(text, text, bigint, text);
drop function if exists finance.request_protocol_fee_sweep(text, text, bigint, text, boolean);

create or replace function finance.request_protocol_fee_sweep(
  p_asset text,
  p_target_pool text default 'operator_profit',
  p_amount bigint default null,
  p_destination text default null,
  p_force boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_custody finance.solana_custody;
  v_policy finance.fee_distribution_policies;
  v_dest text;
  v_id uuid := gen_random_uuid();
  v_batch_id uuid := gen_random_uuid();
  v_acc uuid;
  v_acc_wit uuid;
  v_avail bigint;
  v_amount bigint := p_amount;
  v_pool text := p_target_pool;
  v_sweep_results jsonb := '[]'::jsonb;
  v_sub_pool text;
  v_sub_dest text;
  v_sub_bal bigint;
  v_sub_id uuid;
  v_player_liabilities bigint;
  v_total_retained bigint;
  v_buffer bigint;
begin
  if p_asset is null or p_asset not in ('SOL', 'SOL_DEVNET') then
    raise exception 'invalid_asset';
  end if;

  select * into v_custody from finance.solana_custody where asset = p_asset for share;
  if not found then raise exception 'custody_not_configured'; end if;
  if not v_custody.withdrawals_enabled then raise exception 'withdrawals_disabled'; end if;

  select * into v_policy from finance.fee_distribution_policies where asset = p_asset for update;
  if not found then raise exception 'fee_policy_not_configured'; end if;

  -- Enforce minimum sweep interval to prevent rapid-fire drain unless explicitly forced
  if not p_force and v_policy.last_sweep_at is not null and (clock_timestamp() - v_policy.last_sweep_at) < v_policy.min_sweep_interval then
    raise exception 'sweep_interval_not_elapsed';
  end if;

  v_buffer := coalesce(v_custody.min_treasury_buffer, 50000000);

  -- Compute current player liabilities vs total retained treasury lamports
  select coalesce(sum(balance) filter (where purpose = 'user'), 0)::bigint,
         coalesce(sum(balance) filter (where purpose <> 'clearing'), 0)::bigint
  into v_player_liabilities, v_total_retained
  from finance.accounts
  where asset = p_asset;

  -- Support 'all' to sweep all 4 Phantom wallets at once
  if v_pool = 'all' then
    for v_sub_pool in select unnest(array['operator_profit', 'creator_royalties', 'compute_gas', 'insurance_reserve']) loop
      v_sub_dest := case v_sub_pool
        when 'operator_profit' then coalesce(v_custody.operator_destination, v_custody.treasury)
        when 'creator_royalties' then coalesce(v_custody.creator_destination, v_custody.treasury)
        when 'compute_gas' then coalesce(v_custody.compute_destination, v_custody.treasury)
        when 'insurance_reserve' then coalesce(v_custody.insurance_destination, v_custody.treasury)
      end;

      v_acc := finance.account(p_asset, 'fees', v_sub_pool);
      select balance into v_sub_bal from finance.accounts where id = v_acc for update;

      if coalesce(v_sub_bal, 0) > 0 then
        -- Enforce gas buffer per sub-pool reservation
        if not p_force and (v_total_retained - v_sub_bal) < (v_player_liabilities + v_buffer) then
          -- Scale down sweep if possible, or skip to preserve omnibus operational liquidity
          v_sub_bal := greatest(0, (v_total_retained - (v_player_liabilities + v_buffer)));
        end if;

        if v_sub_bal > 0 then
          v_sub_id := gen_random_uuid();
          v_acc_wit := finance.account(p_asset, 'withdrawal', v_sub_id::text);

          perform finance.post(
            'reserve:' || v_sub_id,
            v_acc,
            v_acc_wit,
            v_sub_bal,
            'fee_sweep_reserved'
          );

          insert into finance.withdrawals(
            id, user_id, asset, address, amount, state, is_sweep, target_pool, batch_id
          ) values (
            v_sub_id, null, p_asset, v_sub_dest, v_sub_bal, 'queued', true, v_sub_pool, v_batch_id
          );

          insert into finance.fee_sweeps(
            withdrawal_id, batch_id, asset, amount, destination, source_purpose, status
          ) values (
            v_sub_id, v_batch_id, p_asset, v_sub_bal, v_sub_dest, v_sub_pool, 'queued'
          );

          v_total_retained := v_total_retained - v_sub_bal;

          v_sweep_results := v_sweep_results || jsonb_build_object(
            'pool', v_sub_pool,
            'sweep_id', v_sub_id,
            'amount', v_sub_bal::text,
            'destination', v_sub_dest
          );
        end if;
      end if;
    end loop;

    update finance.fee_distribution_policies
    set last_sweep_at = clock_timestamp()
    where asset = p_asset;

    return jsonb_build_object(
      'status', 'success',
      'action', 'sweep_all',
      'asset', p_asset,
      'batch_id', v_batch_id,
      'sweeps', v_sweep_results
    );
  end if;

  -- Single pool sweep
  if v_pool not in ('operator_profit', 'creator_royalties', 'compute_gas', 'insurance_reserve') then
    raise exception 'invalid_target_pool';
  end if;

  v_dest := coalesce(
    p_destination,
    case v_pool
      when 'operator_profit' then v_custody.operator_destination
      when 'creator_royalties' then v_custody.creator_destination
      when 'compute_gas' then v_custody.compute_destination
      when 'insurance_reserve' then v_custody.insurance_destination
    end,
    v_custody.treasury
  );

  if not finance.solana_base58(v_dest, 32) or v_dest = '11111111111111111111111111111111' then
    raise exception 'invalid_destination';
  end if;

  v_acc := finance.account(p_asset, 'fees', v_pool);
  select balance into v_avail from finance.accounts where id = v_acc for update;

  if v_amount is null then
    v_amount := v_avail;
  end if;

  if coalesce(v_amount, 0) <= 0 then
    raise exception 'invalid_sweep_amount';
  end if;

  if coalesce(v_avail, 0) < v_amount then
    raise exception 'insufficient_pool_funds';
  end if;

  -- Enforce minimum treasury gas and rent buffer
  if not p_force and (v_total_retained - v_amount) < (v_player_liabilities + v_buffer) then
    raise exception 'treasury_buffer_breach';
  end if;

  -- Atomically reserve sweep in withdrawal account
  v_acc_wit := finance.account(p_asset, 'withdrawal', v_id::text);
  perform finance.post(
    'reserve:' || v_id,
    v_acc,
    v_acc_wit,
    v_amount,
    'fee_sweep_reserved'
  );

  -- Enqueue into withdrawals outbox
  insert into finance.withdrawals(
    id, user_id, asset, address, amount, state, is_sweep, target_pool, batch_id
  ) values (
    v_id, null, p_asset, v_dest, v_amount, 'queued', true, v_pool, v_batch_id
  );

  -- Insert audit log
  insert into finance.fee_sweeps(
    withdrawal_id, batch_id, asset, amount, destination, source_purpose, status
  ) values (
    v_id, v_batch_id, p_asset, v_amount, v_dest, v_pool, 'queued'
  );

  update finance.fee_distribution_policies
  set last_sweep_at = clock_timestamp()
  where asset = p_asset;

  return jsonb_build_object(
    'status', 'success',
    'sweep_id', v_id,
    'batch_id', v_batch_id,
    'pool', v_pool,
    'asset', p_asset,
    'amount', v_amount::text,
    'destination', v_dest,
    'state', 'queued',
    'message', 'Fee sweep reserved and queued for Phantom hot wallet transfer.'
  );
end $$;

-- 10. Helper procedure to configure the 4 Phantom Hot Wallets
create or replace function finance.configure_phantom_fee_wallets(
  p_asset text,
  p_operator text default null,
  p_creator text default null,
  p_compute text default null,
  p_insurance text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_asset is null or p_asset not in ('SOL', 'SOL_DEVNET') then
    raise exception 'invalid_asset';
  end if;

  if p_operator is not null and (not finance.solana_base58(p_operator, 32) or p_operator = '11111111111111111111111111111111') then
    raise exception 'invalid_operator_address';
  end if;
  if p_creator is not null and (not finance.solana_base58(p_creator, 32) or p_creator = '11111111111111111111111111111111') then
    raise exception 'invalid_creator_address';
  end if;
  if p_compute is not null and (not finance.solana_base58(p_compute, 32) or p_compute = '11111111111111111111111111111111') then
    raise exception 'invalid_compute_address';
  end if;
  if p_insurance is not null and (not finance.solana_base58(p_insurance, 32) or p_insurance = '11111111111111111111111111111111') then
    raise exception 'invalid_insurance_address';
  end if;

  update finance.solana_custody
  set operator_destination = coalesce(p_operator, operator_destination),
      creator_destination = coalesce(p_creator, creator_destination),
      compute_destination = coalesce(p_compute, compute_destination),
      insurance_destination = coalesce(p_insurance, insurance_destination)
  where asset = p_asset;

  return jsonb_build_object(
    'status', 'updated',
    'asset', p_asset,
    'operator_destination', (select operator_destination from finance.solana_custody where asset = p_asset),
    'creator_destination', (select creator_destination from finance.solana_custody where asset = p_asset),
    'compute_destination', (select compute_destination from finance.solana_custody where asset = p_asset),
    'insurance_destination', (select insurance_destination from finance.solana_custody where asset = p_asset)
  );
end $$;

-- 11. Protocol Fee Metrics & Proof-of-Reserves Function for the 4 Phantom Wallets
create or replace function finance.get_protocol_fee_metrics(p_asset text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_unallocated bigint;
  v_operator bigint;
  v_creator bigint;
  v_compute bigint;
  v_insurance bigint;
  v_total_swept bigint;
  v_sweeps jsonb;
  v_custody finance.solana_custody;
begin
  select coalesce(sum(balance) filter (where reference = 'platform'), 0)::bigint,
         coalesce(sum(balance) filter (where reference = 'operator_profit'), 0)::bigint,
         coalesce(sum(balance) filter (where reference = 'creator_royalties'), 0)::bigint,
         coalesce(sum(balance) filter (where reference = 'compute_gas'), 0)::bigint,
         coalesce(sum(balance) filter (where reference = 'insurance_reserve'), 0)::bigint
  into v_unallocated, v_operator, v_creator, v_compute, v_insurance
  from finance.accounts
  where asset = p_asset and purpose = 'fees';

  select coalesce(sum(amount) filter (where status = 'confirmed'), 0)::bigint
  into v_total_swept
  from finance.fee_sweeps
  where asset = p_asset;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'withdrawal_id', s.withdrawal_id,
      'amount', s.amount::text,
      'destination', s.destination,
      'source_purpose', s.source_purpose,
      'status', s.status,
      'signature', s.signature,
      'created_at', s.created_at,
      'confirmed_at', s.confirmed_at
    ) order by s.created_at desc
  ), '[]'::jsonb)
  into v_sweeps
  from (select * from finance.fee_sweeps where asset = p_asset order by created_at desc limit 20) s;

  select * into v_custody from finance.solana_custody where asset = p_asset;

  return jsonb_build_object(
    'asset', p_asset,
    'unallocated_fees', coalesce(v_unallocated, 0)::text,
    'operator_profit_balance', coalesce(v_operator, 0)::text,
    'creator_royalties_balance', coalesce(v_creator, 0)::text,
    'compute_gas_reserve', coalesce(v_compute, 0)::text,
    'insurance_reserve', coalesce(v_insurance, 0)::text,
    'total_fees_retained', (coalesce(v_unallocated, 0) + coalesce(v_operator, 0) + coalesce(v_creator, 0) + coalesce(v_compute, 0) + coalesce(v_insurance, 0))::text,
    'total_fees_swept_onchain', coalesce(v_total_swept, 0)::text,
    'wallets', jsonb_build_object(
      'operator', coalesce(v_custody.operator_destination, v_custody.treasury),
      'creator', coalesce(v_custody.creator_destination, v_custody.treasury),
      'compute', coalesce(v_custody.compute_destination, v_custody.treasury),
      'insurance', coalesce(v_custody.insurance_destination, v_custody.treasury)
    ),
    'auto_sweep_threshold', coalesce(v_custody.auto_sweep_threshold, 100000000)::text,
    'recent_sweeps', v_sweeps
  );
end $$;

-- 12. Automated Reclamation of Stale / Expired Fee Sweeps
create or replace function finance.reclaim_expired_fee_sweeps(
  p_asset text,
  p_timeout_seconds integer default 300
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_rec record;
  v_reclaimed_count integer := 0;
  v_reclaimed_amount bigint := 0;
begin
  for v_rec in
    select w.id, w.amount, w.target_pool
    from finance.withdrawals w
    where w.asset = p_asset
      and coalesce(w.is_sweep, false) = true
      and w.state in ('queued', 'leased')
      and w.created_at < (clock_timestamp() - (p_timeout_seconds || ' seconds')::interval)
      and (w.lease_until is null or w.lease_until < clock_timestamp())
    for update skip locked
  loop
    begin
      perform finance.cancel_unsigned_withdrawal(v_rec.id);
      update finance.fee_sweeps
      set status = 'cancelled'
      where withdrawal_id = v_rec.id;

      v_reclaimed_count := v_reclaimed_count + 1;
      v_reclaimed_amount := v_reclaimed_amount + v_rec.amount;
    exception when others then
      null;
    end;
  end loop;

  return jsonb_build_object(
    'status', 'success',
    'asset', p_asset,
    'reclaimed_count', v_reclaimed_count,
    'reclaimed_amount', v_reclaimed_amount::text
  );
end $$;

-- 13. Sync fee_sweeps table with confirmation trigger on finance.withdrawals
create or replace function finance.sync_fee_sweep_confirmation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.is_sweep, false) = true then
    update finance.fee_sweeps
    set status = new.state,
        signature = new.signature,
        confirmed_at = case when new.state = 'confirmed' then clock_timestamp() else confirmed_at end
    where withdrawal_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists sync_fee_sweep_confirmation_trigger on finance.withdrawals;
create trigger sync_fee_sweep_confirmation_trigger
  after update on finance.withdrawals
  for each row execute function finance.sync_fee_sweep_confirmation();

-- 14. Strict RPC Execution Privileges (Restricted Exclusively to service_role)
revoke all on function finance.distribute_platform_fees(text, uuid) from public, anon, authenticated;
grant execute on function finance.distribute_platform_fees(text, uuid) to service_role;

revoke all on function finance.request_protocol_fee_sweep(text, text, bigint, text, boolean) from public, anon, authenticated;
grant execute on function finance.request_protocol_fee_sweep(text, text, bigint, text, boolean) to service_role;

revoke all on function finance.reclaim_expired_fee_sweeps(text, integer) from public, anon, authenticated;
grant execute on function finance.reclaim_expired_fee_sweeps(text, integer) to service_role;

revoke all on function finance.configure_phantom_fee_wallets(text, text, text, text, text) from public, anon, authenticated;
grant execute on function finance.configure_phantom_fee_wallets(text, text, text, text, text) to service_role;

revoke all on function finance.get_protocol_fee_metrics(text) from public, anon, authenticated;
grant execute on function finance.get_protocol_fee_metrics(text) to service_role;
