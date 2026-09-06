-- Runner-only fixture: executed before migration 007, inside a rolled-back
-- transaction. Never run against a linked project or an existing cluster.
insert into auth.users values('90000000-0000-4000-8000-000000000001'),('90000000-0000-4000-8000-000000000002');
select public.grant_credits('90000000-0000-4000-8000-000000000001',1000,gen_random_uuid());
select public.create_battle('90000000-0000-4000-8000-000000000003','upgrade-receipts','Upgrade receipts',2,now()-interval '1 hour',now()+interval '1 hour',
 '[{"asset":"CREDITS","entry_amount":"100","fee_bps":0,"prize_bps":[10000]}]');
select public.open_battle('90000000-0000-4000-8000-000000000003');
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
select public.enter_battle('90000000-0000-4000-8000-000000000003','CREDITS');
