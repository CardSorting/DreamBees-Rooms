begin;
insert into auth.users(id) values('44000000-0000-4000-8000-ffffffffffff');
do $$ begin
 if play.credits('44000000-0000-4000-8000-ffffffffffff')<>0 then raise exception 'unverified credits'; end if;
 if not exists(select 1 from finance.accounts where owner_id='44000000-0000-4000-8000-ffffffffffff' and asset='CREDITS') then raise exception 'missing signup wallet'; end if;
end $$;
update auth.users set email_confirmed_at=now() where id='44000000-0000-4000-8000-ffffffffffff';
do $$ begin
 if play.credits('44000000-0000-4000-8000-ffffffffffff')<>100 then raise exception 'welcome missing'; end if;
 perform finance.sync_credit_wallet('44000000-0000-4000-8000-ffffffffffff');
 if play.credits('44000000-0000-4000-8000-ffffffffffff')<>100 then raise exception 'duplicate welcome'; end if;
end $$;
rollback;
select count(*) accounts,count(*) filter(where exists(select 1 from finance.accounts a where a.owner_id=u.id and a.asset='CREDITS')) provisioned from auth.users u;
