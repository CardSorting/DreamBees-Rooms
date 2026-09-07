begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'ASSERT: %',message;end if;end $$;
insert into auth.users values('43000000-0000-4000-8000-000000000001'),('43000000-0000-4000-8000-000000000002'),('43000000-0000-4000-8000-000000000003');
insert into public.studio_profiles(id,handle,display_name) values('43000000-0000-4000-8000-000000000001','play_alice','Alice'),('43000000-0000-4000-8000-000000000002','play_bob','Bob');
select public.grant_credits('43000000-0000-4000-8000-000000000001',200,gen_random_uuid());
select public.grant_credits('43000000-0000-4000-8000-000000000002',200,gen_random_uuid());
select public.play_configure(40,25,true);
select public.play_worker_heartbeat(true);
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000001',true);
do $$ declare snap jsonb;p jsonb;r jsonb;sessionid uuid;job jsonb;v uuid;begin
 snap:=public.play_snapshot('hive');
 perform pg_temp.assert(snap->'wallet'->>'credits'='200','existing credit balance');
 p:=jsonb_build_object('id',gen_random_uuid(),'expectedVersion',snap->'version','type','enter','quoteId',snap->'quote'->>'id');
 r:=public.play_command('hive',p);perform pg_temp.assert(r->>'status'='accepted','entry accepted');
 sessionid:=(r->'snapshot'->'session'->>'id')::uuid;
 perform pg_temp.assert(r->'snapshot'->'wallet'->>'credits'='160','one entry debit');
 r:=public.play_command('hive',p);perform pg_temp.assert(r->'snapshot'->'wallet'->>'credits'='160','idempotent entry');
 begin perform public.play_command('hive',p||'{"amount":1}');raise exception 'forged fee accepted';exception when raise_exception then if sqlerrm<>'INVALID_COMMAND' then raise;end if;end;
 begin perform public.play_command('hive',p||jsonb_build_object('quoteId',gen_random_uuid()));raise exception 'changed payload accepted';exception when raise_exception then if sqlerrm<>'IDEMPOTENCY_CONFLICT' then raise;end if;end;
 p:=p||jsonb_build_object('id',gen_random_uuid());r:=public.play_command('hive',p);perform pg_temp.assert(r->>'status'='rejected' and r->'snapshot'->'wallet'->>'credits'='160','second-key entry cannot double charge');
 r:=public.play_command('hive',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','dream','sessionId',sessionid,'mode','style','styleId','ink'));perform pg_temp.assert(r->'snapshot'->'session'->>'phase'='generating','durable generation');
 begin perform public.play_tick();raise exception 'client worker exposed';exception when insufficient_privilege then null;end;
 begin perform * from play.hive_sessions;raise exception 'private tables exposed';exception when insufficient_privilege then null;end;
 v:=gen_random_uuid();r:=public.play_receipt('hive',v);perform pg_temp.assert(r->>'status'='rejected','missing receipt fenced');
 r:=public.play_command('hive',jsonb_build_object('id',v,'expectedVersion',0,'type','enter','quoteId',snap->'quote'->>'id'));perform pg_temp.assert(r->>'status'='rejected','late command fenced by tombstone');
end $$;
reset role;
-- Claim -> dispatch -> object storage -> durable image. A real worker supplies these receipts.
do $$ declare j jsonb;i integer;begin
 for i in 0..7 loop
 j:=public.play_claim_image();perform pg_temp.assert(j is not null,'image job claim');
 perform public.play_image_step((j->>'id')::uuid,(j->>'token')::uuid,'dispatch','test image prompt');
 perform public.play_image_step((j->>'id')::uuid,(j->>'token')::uuid,'ready',j->>'accountId'||'/'||(j->>'id')||'.png');
 end loop;
 perform public.play_tick();
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000001',true);
do $$ declare snap jsonb;s jsonb;p jsonb;r jsonb;i integer;begin
 snap:=public.play_snapshot('hive');s:=snap->'session';
 perform pg_temp.assert(s->>'phase'='reveal' and jsonb_array_length(s->'images')=8 and jsonb_array_length(s->'pairs')=4,'eight unique images four pairs');
 r:=public.play_command('hive',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','begin_choices','sessionId',s->>'id'));
 p:=jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','choose','sessionId',s->>'id','pairIndex',2,'imageId',s->'pairs'->2->>0);
 r:=public.play_command('hive',p);perform pg_temp.assert(r->>'status'='rejected','out of order choice rejected');
 p:=p||jsonb_build_object('id',gen_random_uuid(),'pairIndex',0);r:=public.play_command('hive',p);perform pg_temp.assert(r->>'status'='rejected','foreign pair rejected');
 for i in 0..3 loop
 p:=jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','choose','sessionId',s->>'id','pairIndex',i,'imageId',s->'pairs'->i->>0);
 r:=public.play_command('hive',p);perform pg_temp.assert(r->>'status'='accepted','valid choice accepted');
 r:=public.play_command('hive',p);perform pg_temp.assert(jsonb_array_length(r->'snapshot'->'session'->'choices')=i+1,'choice replay immutable');
 end loop;
 perform pg_temp.assert(r->'snapshot'->'session'->>'phase'='complete','four selections complete');
 perform pg_temp.assert(r->'snapshot'->'collection'->0->'reward'->>'status'='pending','completion before reward');
 perform pg_temp.assert(r->'snapshot'->'wallet'->>'honey'='0','pending Honey not fabricated');
 
end $$;
reset role;
select public.play_tick();select public.play_tick();
select pg_temp.assert((select count(*) from play.honey_ledger)=1,'Honey issued once');
select pg_temp.assert(play.honey('43000000-0000-4000-8000-000000000001')=25,'Honey balance');
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000002',true);
select pg_temp.assert(public.play_snapshot('hive')->'session'='null'::jsonb,'other session private');
reset role;
select pg_temp.assert((select public.play_image_path(id) from play.hive_images limit 1) is null,'other image private');
-- Worker loss closes paid entry without hiding an existing visit.
update play.worker_health set last_seen=clock_timestamp()-interval '1 minute';
select pg_temp.assert(public.play_snapshot('hive')->'capabilities'->>'entry'='false','stale worker closes entry');
select public.play_worker_heartbeat(true);
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000003',true);
do $$ declare s jsonb;r jsonb;begin
 s:=public.play_snapshot('hive');
 perform pg_temp.assert(s->'quote'->>'reason'='insufficient_credits','insufficient entry quote');
 r:=public.play_command('hive',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','enter','quoteId',s->'quote'->>'id'));
 perform pg_temp.assert(r->>'status'='rejected' and r->'snapshot'->'session'='null'::jsonb and r->'snapshot'->'wallet'->>'credits'='0','no charge on failed entry');
end $$;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000002',true);
do $$ declare s jsonb;r jsonb;begin
 s:=public.play_snapshot('hive');r:=public.play_command('hive',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','enter','quoteId',s->'quote'->>'id'));
 r:=public.play_command('hive',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','dream','sessionId',r->'snapshot'->'session'->>'id','mode','style','styleId','clay'));
end $$;
reset role;
do $$ declare j jsonb;other jsonb;begin
 j:=public.play_claim_image();
 perform public.play_image_step((j->>'id')::uuid,(j->>'token')::uuid,'dispatch','First durable image');
 perform public.play_image_step((j->>'id')::uuid,(j->>'token')::uuid,'ready',j->>'accountId'||'/'||(j->>'id')||'.png');
 other:=public.play_claim_image();
 perform public.play_image_step((other->>'id')::uuid,(other->>'token')::uuid,'dispatch','Provider may already have produced this image');
 update play.hive_images set lease_until=clock_timestamp()-interval '1 second' where id=(other->>'id')::uuid;
 perform public.play_tick();
 perform pg_temp.assert((select state='unknown' from play.hive_images where id=(other->>'id')::uuid),'crashed dispatch is unknown');
 perform pg_temp.assert((select state='ready' from play.hive_images where id=(j->>'id')::uuid),'successful sibling retained');
 begin perform public.play_image_step((other->>'id')::uuid,(other->>'token')::uuid,'failed','retry');raise exception 'expired lease accepted';exception when raise_exception then if sqlerrm<>'lease_lost' then raise;end if;end;
 perform public.play_resolve_generation((other->>'id')::uuid,'Provider receipt verified: request did not produce an image.');
 perform public.play_tick();
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000002',true);
do $$ declare s jsonb;r jsonb;begin
 s:=public.play_snapshot('hive');perform pg_temp.assert(s->'session'->>'phase'='generation_failed','confirmed retry available');
 r:=public.play_command('hive',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','recover','sessionId',s->'session'->>'id'));
 perform pg_temp.assert(r->'snapshot'->'wallet'->>'credits'='160' and jsonb_array_length(r->'snapshot'->'session'->'images')=1,'recovery keeps image and original debit');
end $$;
reset role;
-- Configure a real funded tournament and real eligible Studio artwork.
insert into public.studio_rooms(id,slug,title,visibility) values('43000000-0000-4000-8000-000000000010','play-public','Public dream','public');
insert into public.studio_generations(id,user_id,room_id,prompt,effective_prompt,status) values
 ('43000000-0000-4000-8000-000000000011','43000000-0000-4000-8000-000000000001','43000000-0000-4000-8000-000000000010','Moon garden','Moon garden','succeeded'),
 ('43000000-0000-4000-8000-000000000012','43000000-0000-4000-8000-000000000002','43000000-0000-4000-8000-000000000010','Dream stair','Dream stair','succeeded');
insert into public.studio_artworks(id,generation_id,user_id,room_id,prompt,storage_path) select id,id,user_id,room_id,prompt,user_id||'/'||id||'.png' from public.studio_generations where id in ('43000000-0000-4000-8000-000000000011','43000000-0000-4000-8000-000000000012');
select public.play_create_event('43000000-0000-4000-8000-000000000020','First arena',50,2,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 minute',15);
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000001',true);
do $$ begin
 begin perform public.enter_battle('43000000-0000-4000-8000-000000000020','CREDITS');raise exception 'legacy entry bypass';exception when raise_exception then if sqlerrm<>'use_play_entry' then raise;end if;end;
end $$;
do $$ declare u uuid;s jsonb;r jsonb;p jsonb;begin
 foreach u in array array['43000000-0000-4000-8000-000000000001','43000000-0000-4000-8000-000000000002']::uuid[] loop
 perform set_config('request.jwt.claim.sub',u::text,true);s:=public.play_snapshot('tournament');
 p:=jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','enter','eventId','43000000-0000-4000-8000-000000000020','quoteId',s->'events'->0->'quote'->>'id');
 r:=public.play_command('tournament',p);perform pg_temp.assert(r->>'status'='accepted','tournament entry');
 perform pg_temp.assert(r->'snapshot'->'events'->0->'entry'->>'selectionStatus'='locked','random selection bound atomically');
 end loop;
end $$;
reset role;
-- Test-only clock compression; production rules remain immutable.
alter table finance.battles disable trigger guard_battle_state;
update finance.battles set closes_at=clock_timestamp()-interval '1 second' where id='43000000-0000-4000-8000-000000000020';
alter table finance.battles enable trigger guard_battle_state;
update play.events set starts_at=clock_timestamp()-interval '1 second';
select public.play_tick();
update play.matches set starts_at=clock_timestamp()-interval '1 second',ends_at=clock_timestamp()+interval '30 seconds',next_at=clock_timestamp()+interval '50 seconds';
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000001',true);
do $$ declare s jsonb;r jsonb;p jsonb;begin
 s:=public.play_snapshot('tournament');
 p:=jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','vote','eventId',s->'events'->0->>'id','matchId',s->'events'->0->'match'->>'id','side','left');
 r:=public.play_command('tournament',p);perform pg_temp.assert(r->>'status'='rejected','self vote rejected');
 perform set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000003',true);
 p:=p||jsonb_build_object('id',gen_random_uuid());r:=public.play_command('tournament',p);perform pg_temp.assert(r->>'status'='accepted','spectator vote accepted');
 r:=public.play_command('tournament',p);perform pg_temp.assert(r->'snapshot'->'events'->0->'match'->>'leftVotes'='1','vote replay does not increment');
 p:=p||jsonb_build_object('id',gen_random_uuid(),'side','right');r:=public.play_command('tournament',p);perform pg_temp.assert(r->>'status'='rejected','second vote locked');
 
end $$;
reset role;
update play.matches set ends_at=clock_timestamp();select public.play_tick();
select pg_temp.assert((select winner='left' and left_votes=1 and right_votes=0 from play.matches),'authoritative tally');
set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-4000-8000-000000000002',true);
do $$ declare s jsonb;r jsonb;begin
 s:=public.play_snapshot('tournament');r:=public.play_command('tournament',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','vote','eventId',s->'events'->0->>'id','matchId',s->'events'->0->'match'->>'id','side','right'));
 perform pg_temp.assert(r->'error'->>'code'='VOTE_CLOSED','deadline enforced');end $$;
reset role;
update play.matches set next_at=clock_timestamp()-interval '1 second';select public.play_tick();select public.play_tick();
select pg_temp.assert((select count(*) from finance.settlements where battle_id='43000000-0000-4000-8000-000000000020')=1,'settlement exactly once');
select pg_temp.assert((select status='complete' from play.events),'complete event');
select pg_temp.assert((select sum((result->'credits'->>'award')::bigint) from play.entries)=100,'prizes conserve entry pool');
select pg_temp.assert((select count(*) from play.entries where result->'elo'->>'status'='settled')=2,'both ELO receipts');
select pg_temp.assert((select count(*) from play.entries where (result->'credits'->>'net')::bigint<0)=1,'negative net preserved');
select finance.assert_battle_funding('43000000-0000-4000-8000-000000000020');
-- A tied match is an official tie; settlement failure preserves confirmed results and retries safely.
select public.play_create_event('43000000-0000-4000-8000-000000000030','Tied arena',10,2,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 minute',15);
set local role authenticated;
do $$ declare u uuid;s jsonb;r jsonb;begin
 foreach u in array array['43000000-0000-4000-8000-000000000001','43000000-0000-4000-8000-000000000002']::uuid[] loop
 perform set_config('request.jwt.claim.sub',u::text,true);s:=public.play_snapshot('tournament');
 r:=public.play_command('tournament',jsonb_build_object('id',gen_random_uuid(),'expectedVersion',0,'type','enter','eventId','43000000-0000-4000-8000-000000000030','quoteId',s->'events'->0->'quote'->>'id'));
 perform pg_temp.assert(r->>'status'='accepted','second event entry');
 end loop;
end $$;
reset role;
alter table finance.battles disable trigger guard_battle_state;
update finance.battles set closes_at=clock_timestamp()-interval '1 second' where id='43000000-0000-4000-8000-000000000030';
alter table finance.battles enable trigger guard_battle_state;
update play.events set starts_at=clock_timestamp()-interval '1 second' where id='43000000-0000-4000-8000-000000000030';
select public.play_tick();
update play.matches set ends_at=clock_timestamp(),next_at=clock_timestamp() where event_id='43000000-0000-4000-8000-000000000030';
create function pg_temp.block_play_settlement() returns trigger language plpgsql as $$ begin raise exception 'simulated settlement outage';end $$;
create trigger test_settlement_outage before insert on finance.awards for each row execute function pg_temp.block_play_settlement();
select public.play_tick();
select pg_temp.assert((select winner='tie' from play.matches where event_id='43000000-0000-4000-8000-000000000030'),'no-vote match ties');
select pg_temp.assert((select status='complete' from play.events where id='43000000-0000-4000-8000-000000000030'),'results survive settlement failure');
select pg_temp.assert((select count(*) from play.entries where event_id='43000000-0000-4000-8000-000000000030' and result->'credits'->>'status'='pending')=2,'pending receipts preserved');
select pg_temp.assert(not exists(select 1 from finance.settlements where battle_id='43000000-0000-4000-8000-000000000030'),'failed settlement rolls back all money');
drop trigger test_settlement_outage on finance.awards;
select public.play_tick();select public.play_tick();
select pg_temp.assert((select count(*) from finance.settlements where battle_id='43000000-0000-4000-8000-000000000030')=1,'settlement replay posts once');
select finance.assert_battle_funding('43000000-0000-4000-8000-000000000030');
select 'PLAY_SNAPSHOT:'||public.play_snapshot('hive')::text;
select 'PLAY_SNAPSHOT:'||public.play_snapshot('tournament')::text;
rollback;
