begin;
create function finance.guard_pool_rules() returns trigger language plpgsql set search_path = '' as $$
declare v_battle uuid;
begin
  v_battle := case when tg_op='DELETE' then old.battle_id else new.battle_id end;
  perform 1 from finance.battles where id=v_battle and state='draft' for update;
  if not found then raise exception 'pool_rules_locked'; end if;
  if tg_op='UPDATE' and old.battle_id<>new.battle_id then raise exception 'pool_battle_immutable'; end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
create trigger guard_pool_rules before insert or update or delete on finance.battle_pools for each row execute function finance.guard_pool_rules();
create function finance.guard_battle_state() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.state<>'draft' and (new.capacity,new.opens_at,new.closes_at,new.rules_version) is distinct from (old.capacity,old.opens_at,old.closes_at,old.rules_version)
    then raise exception 'battle_rules_locked'; end if;
  if new.state<>old.state and not (
    (old.state='draft' and new.state in ('open','cancelled')) or
    (old.state='open' and new.state in ('locked','cancelled')) or
    (old.state='locked' and new.state in ('settled','cancelled'))
  ) then raise exception 'invalid_battle_transition'; end if;
  return new;
end $$;
create trigger guard_battle_state before update on finance.battles for each row execute function finance.guard_battle_state();
create trigger immutable_deposits before update or delete on finance.solana_deposits for each row execute function finance.immutable();
create trigger immutable_bonus_funding before update or delete on finance.bonus_funding for each row execute function finance.immutable();
revoke all on function finance.guard_pool_rules(),finance.guard_battle_state() from public,anon,authenticated,service_role;
commit;
