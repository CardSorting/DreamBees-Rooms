-- Authoritative match evidence and durable player actions.
-- Binds gameplay outcome certification directly to financial settlement.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table finance.match_actions (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null references finance.battles(id),
  user_id uuid not null references auth.users(id),
  sequence_num integer not null check (sequence_num > 0),
  action_type text not null check (action_type in ('move', 'score', 'submission', 'timeout')),
  payload jsonb not null default '{}'::jsonb,
  client_timestamp bigint not null,
  server_timestamp bigint not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (battle_id, user_id, sequence_num)
);

create table finance.match_evidence (
  battle_id uuid primary key references finance.battles(id),
  rules_version text not null,
  seed text not null,
  actions_digest text not null check (length(actions_digest) = 64),
  evidence_digest text not null check (length(evidence_digest) = 64),
  ranked_users uuid[] not null,
  outcomes jsonb not null,
  certified_at timestamptz not null default clock_timestamp()
);

-- Immutability triggers: match actions and certified evidence cannot be updated or deleted
create function finance.guard_immutable_evidence() returns trigger
language plpgsql as $$
begin
  raise exception 'immutable_match_evidence';
end $$;

create trigger guard_match_actions before update or delete on finance.match_actions
  for each row execute function finance.guard_immutable_evidence();

create trigger guard_match_evidence before update or delete on finance.match_evidence
  for each row execute function finance.guard_immutable_evidence();

-- RLS: Enable RLS and revoke direct modification from public/anon/authenticated
alter table finance.match_actions enable row level security;
alter table finance.match_evidence enable row level security;

revoke all on finance.match_actions from public, anon, authenticated;
revoke all on finance.match_evidence from public, anon, authenticated;

grant select on finance.match_actions to authenticated;
grant select on finance.match_evidence to authenticated;

create policy match_actions_select on finance.match_actions for select
  to authenticated using (user_id = auth.uid());

create policy match_evidence_select on finance.match_evidence for select
  to authenticated using (
    exists (select 1 from finance.entries where battle_id = finance.match_evidence.battle_id and user_id = auth.uid())
  );

-- Service-role certification RPC
create function public.certify_battle_evidence(
  p_battle uuid,
  p_rules_version text,
  p_seed text,
  p_actions_digest text,
  p_evidence_digest text,
  p_ranked_users uuid[],
  p_outcomes jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_count integer;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  v_count := coalesce(cardinality(p_ranked_users), 0);
  if v_count = 0 or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
    or v_count <> (select count(*) from finance.entries where battle_id = p_battle)
    or v_count <> (select count(distinct u) from unnest(p_ranked_users) u)
    or exists (select 1 from unnest(p_ranked_users) u where not exists (select 1 from finance.entries where battle_id = p_battle and user_id = u))
  then
    raise exception 'invalid_results';
  end if;

  if length(p_evidence_digest) <> 64 or length(p_actions_digest) <> 64 then
    raise exception 'invalid_evidence_digest';
  end if;

  insert into finance.match_evidence (
    battle_id, rules_version, seed, actions_digest, evidence_digest, ranked_users, outcomes, certified_at
  ) values (
    p_battle, p_rules_version, p_seed, p_actions_digest, p_evidence_digest, p_ranked_users, p_outcomes, clock_timestamp()
  );
end $$;

-- Update settle_battle to enforce evidence consistency whenever evidence is recorded
create or replace function public.settle_battle(p_battle uuid, p_ranked_users uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_battle finance.battles;
  v_previous jsonb;
  v_evidence finance.match_evidence;
  v_count integer;
  v record;
begin
  select * into strict v_battle from finance.battles where id = p_battle for update;
  select results into v_previous from finance.settlements where battle_id = p_battle;
  if found then
    if v_previous is distinct from to_jsonb(p_ranked_users) or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
      then raise exception 'settlement_conflict'; end if;
    perform finance.assert_battle_funding(p_battle);
    return;
  end if;
  if v_battle.state <> 'locked' then raise exception 'battle_not_locked'; end if;

  -- If authoritative evidence was certified for this battle, rankings MUST match
  select * into v_evidence from finance.match_evidence where battle_id = p_battle;
  if found then
    if v_evidence.ranked_users is distinct from p_ranked_users then
      raise exception 'settlement_evidence_mismatch';
    end if;
  end if;

  v_count := coalesce(cardinality(p_ranked_users), 0);
  if v_count = 0 or array_ndims(p_ranked_users) <> 1 or array_lower(p_ranked_users, 1) <> 1
    or v_count <> (select count(*) from finance.entries where battle_id = p_battle)
    or v_count <> (select count(distinct u) from unnest(p_ranked_users) u)
    or exists (select 1 from unnest(p_ranked_users) u where not exists (select 1 from finance.entries where battle_id = p_battle and user_id = u))
    then raise exception 'invalid_results'; end if;

  perform finance.assert_battle_funding(p_battle);
  insert into finance.results select p_battle, u, ord from unnest(p_ranked_users) with ordinality t(u, ord);
  for v in select * from finance.pool_allocation(p_battle) where fee_amount > 0 order by asset loop
    perform finance.account(v.asset, 'fees', 'platform');
  end loop;
  for v in select * from finance.expected_pool_transfers(p_battle, 'settled') order by asset, operation_key loop
    perform finance.post(v.operation_key, v.debit_account, v.credit_account, v.amount::bigint, v.kind);
  end loop;
  insert into finance.awards select p_battle, user_id, asset, base_amount::bigint, bonus_amount::bigint
    from finance.entry_allocation(p_battle) where prize_eligible;
  insert into finance.settlements values (p_battle, to_jsonb(p_ranked_users), clock_timestamp());
  update finance.battles set state = 'settled' where id = p_battle;
end $$;

-- Grant execution privileges to service_role only
revoke execute on function public.certify_battle_evidence(uuid, text, text, text, text, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.certify_battle_evidence(uuid, text, text, text, text, uuid[], jsonb) to service_role;

commit;
