begin;
-- Account Credits are independent of external chain wallets. Lazy daily refill,
-- verified accounts only; missed days never accumulate and existing funds remain.
create table finance.credit_drips (
 user_id uuid primary key references auth.users(id) on delete cascade,
 welcome_at timestamptz,
 next_at timestamptz,
 sequence bigint not null default 0
);
alter table finance.credit_drips enable row level security;
revoke all on finance.credit_drips from public,anon,authenticated;
create function finance.sync_credit_wallet(p_user uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare a uuid; d finance.credit_drips; verified boolean; b bigint; amount bigint; k text;
begin
 -- Same lock as game commands, followed by ledger locks: one consistent order.
 perform play.lock();
 select (coalesce(to_jsonb(u)->>'email_confirmed_at',to_jsonb(u)->>'phone_confirmed_at') is not null)
   and not coalesce((to_jsonb(u)->>'is_anonymous')::boolean,false)
 into verified from auth.users u where id=p_user;
 if not found then raise exception 'account_not_found'; end if;
 a:=finance.account('CREDITS','user',p_user::text,p_user);
 insert into finance.credit_drips(user_id) values(p_user) on conflict do nothing;
 select * into strict d from finance.credit_drips where user_id=p_user for update;
 if not verified then return a; end if;
 select balance into b from finance.accounts where id=a;
 if d.welcome_at is null then
   amount:=greatest(0,100-b); k:='credit-welcome:'||p_user;
   update finance.credit_drips set welcome_at=now(),next_at=now()+interval '24 hours' where user_id=p_user;
 elsif d.next_at<=now() then
   amount:=least(20,greatest(0,100-b)); k:='credit-drip:'||p_user||':'||(d.sequence+1);
   update finance.credit_drips set next_at=now()+interval '24 hours',sequence=sequence+1 where user_id=p_user;
 else return a;
 end if;
 if amount>0 then
  perform finance.post(k,finance.account('CREDITS','clearing','issuance'),a,amount,
   case when d.welcome_at is null then 'welcome_credits' else 'daily_drip' end);
 end if;
 return a;
end $$;
create function finance.provision_signup_wallet() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform finance.sync_credit_wallet(new.id); return new; end $$;
create trigger account_credit_wallet after insert or update on auth.users
for each row execute function finance.provision_signup_wallet();
create function public.account_credits() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a uuid; d finance.credit_drips; result jsonb;
begin
 if u is null then raise exception 'authentication_required'; end if;
 a:=finance.sync_credit_wallet(u);
 select * into strict d from finance.credit_drips where user_id=u;
 result:=public.wallet_summary();
 return result||jsonb_build_object('accountId',u,'walletId',a,'honey',play.honey(u)::text,
 'drip',jsonb_build_object('amount',20,'cap',100,'welcome',100,'nextAt',d.next_at,'verified',d.welcome_at is not null));
end $$;
revoke all on function finance.sync_credit_wallet(uuid),finance.provision_signup_wallet(),public.account_credits() from public,anon,authenticated;
grant execute on function public.account_credits() to authenticated;
-- Existing accounts keep their wallet IDs, purchases, earnings and ledger history.
do $$ declare u uuid; begin for u in select id from auth.users loop perform finance.sync_credit_wallet(u); end loop; end $$;
create or replace function public.play_snapshot(p_kind text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 if auth.uid() is not null then perform finance.sync_credit_wallet(auth.uid()); end if;
 return play.snapshot(p_kind,auth.uid());
end $$;
notify pgrst,'reload schema';

commit;
