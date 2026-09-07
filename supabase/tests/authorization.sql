begin;
create function pg_temp.assert(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %', message; end if; end $$;
insert into auth.users values
 ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
set local role service_role;
select public.grant_credits('00000000-0000-4000-8000-000000000001',123,gen_random_uuid());
select public.grant_credits('00000000-0000-4000-8000-000000000002',456,gen_random_uuid());
reset role;

-- Check every operator RPC, including overloads, rather than only one example.
select pg_temp.assert(not exists (
 select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and (
 (p.proname not in ('account_credits','enter_battle','wallet_summary','battle_catalog','request_sol_withdrawal','studio_can_read','studio_can_write','studio_art_read','studio_accept_invitation','studio_reserve_generation','studio_stage','play_snapshot','play_image_path','play_command','play_receipt') and has_function_privilege('authenticated',p.oid,'EXECUTE'))
 or (p.proname not in ('battle_catalog','studio_can_read','studio_can_write','studio_art_read','play_snapshot','play_image_path') and has_function_privilege('anon',p.oid,'EXECUTE')))
), 'operator RPCs inaccessible to clients');
set local role anon;
do $$ begin
 begin perform public.wallet_summary(); raise exception 'guest wallet exposed';
 exception when insufficient_privilege then null; end;
 begin perform public.enter_battle(gen_random_uuid(),'CREDITS'); raise exception 'guest entry exposed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin perform public.wallet_summary(); raise exception 'missing identity accepted';
 exception when others then if sqlerrm <> 'authentication_required' then raise; end if; end;
 begin perform public.enter_battle(gen_random_uuid(),'CREDITS'); raise exception 'missing identity entry accepted';
 exception when others then if sqlerrm <> 'authentication_required' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select pg_temp.assert((select x->>'available'='123' from jsonb_array_elements(public.wallet_summary()->'balances') x where x->>'asset'='CREDITS'), 'wallet scoped to first identity');
select pg_temp.assert(jsonb_array_length(public.wallet_summary()->'activity')=1, 'other identity activity hidden');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select pg_temp.assert((select x->>'available'='456' from jsonb_array_elements(public.wallet_summary()->'balances') x where x->>'asset'='CREDITS'), 'wallet scoped to second identity');
do $$ begin
 begin perform public.cancel_battle(gen_random_uuid()); raise exception 'client cancellation exposed';
 exception when insufficient_privilege then null; end;
 begin perform public.settle_battle(gen_random_uuid(),array[]::uuid[]); raise exception 'client settlement exposed';
 exception when insufficient_privilege then null; end;
 begin perform * from finance.entries; raise exception 'entries exposed';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
