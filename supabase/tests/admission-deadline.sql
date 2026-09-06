begin;
create function pg_temp.reject(query text,expected text) returns void language plpgsql as $$
begin
  begin execute query;
  exception when others then
    if sqlerrm<>expected then raise exception 'Expected %, got %',expected,sqlerrm; end if;
    return;
  end;
  raise exception 'Accepted expired entry';
end $$;
insert into auth.users values('00000000-0000-4000-8000-000000000001');
select public.grant_credits('00000000-0000-4000-8000-000000000001',100,gen_random_uuid());
select public.create_battle('20000000-0000-4000-8000-000000000001','deadline','Deadline',2,
 clock_timestamp()-interval '1 hour',clock_timestamp()+interval '100 milliseconds',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
select public.open_battle('20000000-0000-4000-8000-000000000001');
select pg_sleep_until((select closes_at+interval '10 milliseconds' from finance.battles));
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select pg_temp.reject($q$select public.enter_battle('20000000-0000-4000-8000-000000000001','CREDITS')$q$,'entry_closed');
reset role;
do $$ begin
  if exists(select 1 from finance.entries) or (select balance from finance.accounts where purpose='user')<>100
    then raise exception 'Expired entry changed funds'; end if;
end $$;
rollback;
