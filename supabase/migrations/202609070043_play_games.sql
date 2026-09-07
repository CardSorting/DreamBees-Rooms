begin;
-- Play v1: persistent game objects; Credits remain in the existing finance ledger.
create schema play;
revoke all on schema play from public, anon, authenticated;
create sequence play.projection_version;
create table play.config (
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 hive_fee bigint not null check(hive_fee>0), honey_reward bigint not null check(honey_reward>=0),
 version integer not null default 1 check(version>0)
);
-- No production price is inferred from design fixtures. Configure explicitly before opening entry.
create table play.styles(id text primary key, name text not null, description text not null, image text not null, direction text not null, active boolean not null default true);
insert into play.styles values
 ('surrealism','Surrealism','Impossible places, familiar feelings.','/art/hive/stair.webp','Surrealist painting with dream logic and unexpected scale',true),
 ('ink','Ink','A world carried by one gesture.','/art/hive/ink.webp','Expressive ink painting with negative space and tactile paper',true),
 ('clay','Clay','Soft forms, improbable objects.','/art/hive/clay.webp','Hand formed sculptural clay photographed with tactile light',true),
 ('print','Analog print','Layers, texture and happy accidents.','/art/hive/print.webp','Experimental analog printmaking, layered pigments and visible paper',true);
create table play.quotes(id uuid primary key default gen_random_uuid(), account_id uuid not null references auth.users(id), kind text not null check(kind in ('hive','tournament')), event_id uuid, amount bigint not null check(amount>0), config_version integer not null, expires_at timestamptz not null default clock_timestamp()+interval '10 minutes');
create index quotes_account on play.quotes(account_id,kind,event_id,expires_at desc);
create table play.receipts(account_id uuid not null references auth.users(id), kind text not null, id uuid not null, payload jsonb not null, status text not null check(status in ('accepted','rejected')), error text, created_at timestamptz not null default clock_timestamp(), primary key(account_id,kind,id));
create table play.hive_sessions(
 id uuid primary key default gen_random_uuid(), account_id uuid not null references auth.users(id), phase text not null default 'mode' check(phase in ('mode','generating','generation_failed','generation_unknown','reveal','choosing','complete')),
 mode text check(mode in ('style','chaos')), style_id text references play.styles(id), direction text, title text not null default 'Your dream',
 entry_amount bigint not null check(entry_amount>0), reward_amount bigint not null check(reward_amount>=0), entry_transfer uuid not null unique references finance.transfers(id),
 choices jsonb not null default '[]', current_pair integer not null default 0 check(current_pair between 0 and 4),
 created_at timestamptz not null default clock_timestamp(), completed_at timestamptz,
 check(jsonb_array_length(choices)=current_pair)
);
create unique index one_active_hive on play.hive_sessions(account_id) where phase<>'complete';
create index hive_account on play.hive_sessions(account_id,created_at desc);
create table play.hive_images(
 id uuid primary key default gen_random_uuid(), session_id uuid not null references play.hive_sessions(id), slot integer not null check(slot between 0 and 7),
 state text not null default 'queued' check(state in ('queued','claimed','dispatched','ready','failed','unknown')),
 prompt text, title text not null default 'An emerging vision', storage_path text, lease_token uuid, lease_until timestamptz, attempts integer not null default 0,
 error text, updated_at timestamptz not null default clock_timestamp(), unique(session_id,slot)
);
create index hive_jobs on play.hive_images(state,updated_at);
create table play.honey_ledger(session_id uuid primary key references play.hive_sessions(id), account_id uuid not null references auth.users(id), amount bigint not null check(amount>=0), balance_after bigint not null check(balance_after>=0), created_at timestamptz not null default clock_timestamp());
create index honey_account on play.honey_ledger(account_id);
create table play.events(
 id uuid primary key references finance.battles(id), starts_at timestamptz not null,
 status text not null default 'open' check(status in ('open','waiting','active','complete','cancelled')),
 rules_version integer not null default 1 check(rules_version=1), -- round robin; win 2, tie 1; entry order breaks standings ties
 vote_seconds integer not null check(vote_seconds between 15 and 300), current_ordinal integer not null default 0,
 created_at timestamptz not null default clock_timestamp()
);
create table play.entries(
 id uuid primary key references finance.entries(id), event_id uuid not null references play.events(id), account_id uuid not null references auth.users(id),
 artwork_id uuid not null references public.studio_artworks(id), image jsonb not null, candidate_ids uuid[] not null,
 balance_before bigint not null, elo_before integer, result jsonb,
 unique(event_id,account_id)
);
create table play.matches(
 id uuid primary key default gen_random_uuid(), event_id uuid not null references play.events(id), ordinal integer not null,
 left_entry uuid not null references play.entries(id), right_entry uuid not null references play.entries(id),
 starts_at timestamptz, ends_at timestamptz, next_at timestamptz,
 winner text check(winner in ('left','right','tie')), left_votes integer not null default 0 check(left_votes>=0), right_votes integer not null default 0 check(right_votes>=0),
 unique(event_id,ordinal), check(left_entry<>right_entry)
);
create table play.votes(match_id uuid not null references play.matches(id), account_id uuid not null references auth.users(id), side text not null check(side in ('left','right')), created_at timestamptz not null default clock_timestamp(), primary key(match_id,account_id));
create table play.worker_health(singleton boolean primary key default true check(singleton),last_seen timestamptz not null,generation_ready boolean not null);
create table play.recovery_audit(id uuid primary key default gen_random_uuid(),image_id uuid not null references play.hive_images(id),evidence text not null check(length(evidence) between 20 and 2000),created_at timestamptz not null default clock_timestamp());
create table play.worker_errors(entity_id uuid primary key,code text not null,last_seen timestamptz not null);
create table play.admissions(event_id uuid not null,account_id uuid not null,primary key(event_id,account_id));
create function play.require_admission() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if exists(select 1 from play.events where id=new.battle_id) and not exists(select 1 from play.admissions where event_id=new.battle_id and account_id=new.user_id) then raise exception 'use_play_entry';end if;
 return new;
end $$;
create trigger play_admission before insert on finance.entries for each row execute function play.require_admission();
-- Authenticated tables are never exposed directly. Only narrow security-definer RPCs below.
do $$ declare t text; begin
 for t in select tablename from pg_tables where schemaname='play' loop
 execute format('alter table play.%I enable row level security',t);
 execute format('revoke all on play.%I from public,anon,authenticated',t);
 end loop;
end $$;
create function play.lock() returns void language sql volatile set search_path='' as $$ select pg_advisory_xact_lock(707070043) $$;
create function play.worker_ready(k text) returns boolean language sql stable set search_path='' as $$ select coalesce((select last_seen>clock_timestamp()-interval '30 seconds' and (k<>'hive' or generation_ready) from play.worker_health where singleton),false) $$;
create function play.credits(u uuid) returns bigint language sql stable set search_path='' as $$ select coalesce((select balance from finance.accounts where asset='CREDITS' and purpose='user' and owner_id=u),0) $$;
create function play.honey(u uuid) returns bigint language sql stable set search_path='' as $$ select coalesce(sum(amount),0)::bigint from play.honey_ledger where account_id=u $$;
create function play.elo(u uuid) returns integer language sql stable set search_path='' as $$ select coalesce((select elo_rating from finance.get_user_career_stats(u)),1200) $$;
create function play.vision(i play.hive_images) returns jsonb language sql immutable set search_path='' as $$ select jsonb_build_object('id',i.id,'url','/api/play/images/'||i.id,'title',i.title) $$;
create function play.session_json(s play.hive_sessions) returns jsonb language plpgsql stable set search_path='' as $$
declare imgs jsonb; pairs jsonb;
begin
 select coalesce(jsonb_agg(play.vision(i) order by slot),'[]') into imgs from play.hive_images i where session_id=s.id and state='ready';
 select coalesce(jsonb_agg(pair order by pair_index),'[]') into pairs from (
 select slot/2 pair_index,jsonb_agg(id order by slot) pair from play.hive_images where session_id=s.id group by slot/2) x;
 return jsonb_build_object('id',s.id,'phase',s.phase,'mode',s.mode,'styleId',s.style_id,'images',imgs,'pairs',case when jsonb_array_length(imgs)=8 then pairs else '[]'::jsonb end,
 'choices',s.choices,'currentPair',s.current_pair,'entryAmount',s.entry_amount::text,'title',s.title,'combId',case when s.phase='complete' then s.id else null end,
 'recoverable',s.phase='generation_failed');
end $$;
create function play.comb_json(s play.hive_sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'sessionId',s.id,'title',s.title,'mode',s.mode,'styleName',(select name from play.styles where id=s.style_id),'createdAt',s.completed_at,
 'images',(select jsonb_agg(play.vision(i) order by (c->>'pairIndex')::integer) from jsonb_array_elements(s.choices) c join play.hive_images i on i.id=(c->>'imageId')::uuid),
 'reward',jsonb_build_object('status',case when h.session_id is null then 'pending' else 'settled' end,'amount',h.amount::text,'balanceAfter',h.balance_after::text)) from (select 1) x left join play.honey_ledger h on h.session_id=s.id
$$;
create function play.quote_json(u uuid,k text,e uuid,amount bigint,v integer,reason text,reward bigint default null) returns jsonb language plpgsql volatile set search_path='' as $$
declare q play.quotes;
begin
 if u is null then return null; end if;
 select * into q from play.quotes where account_id=u and kind=k and event_id is not distinct from e and config_version=v and play.quotes.amount=quote_json.amount and expires_at>clock_timestamp()+interval '1 minute' order by expires_at desc limit 1;
 if not found then insert into play.quotes(account_id,kind,event_id,amount,config_version) values(u,k,e,amount,v) returning * into q; end if;
 return jsonb_strip_nulls(jsonb_build_object('id',q.id,'amount',q.amount::text,'balanceAfter',greatest(0,play.credits(u)-q.amount)::text,'expiresAt',q.expires_at,'eligible',reason is null,'reason',reason,'reward',reward::text));
end $$;
create function play.ranking(e uuid) returns jsonb language sql stable set search_path='' as $$
 with points as(select n.id,n.account_id,n.image,f.created_at,coalesce(sum(case when m.winner='tie' then 1 when (m.left_entry=n.id and m.winner='left') or (m.right_entry=n.id and m.winner='right') then 2 else 0 end),0) score
 from play.entries n join finance.entries f on f.id=n.id left join play.matches m on m.event_id=n.event_id and (m.left_entry=n.id or m.right_entry=n.id) and m.winner is not null where n.event_id=e group by n.id,f.created_at),
 ranked as(select *,row_number() over(order by score desc,created_at,id) rank from points)
 select coalesce(jsonb_agg(jsonb_build_object('rank',rank,'creatorId',account_id,'creator',image->>'creator','image',image,'score',score||' points') order by rank),'[]') from ranked
$$;
create function play.match_json(m play.matches,u uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare l play.entries; r play.entries; n play.matches; t timestamptz:=clock_timestamp(); phase text; lv integer; rv integer;
begin
 select * into l from play.entries where id=m.left_entry; select * into r from play.entries where id=m.right_entry;
 select * into n from play.matches where event_id=m.event_id and ordinal=m.ordinal+1;
 phase:=case when m.starts_at is null then 'waiting' when t<m.starts_at then 'intro' when t<m.ends_at then 'live' when t<m.ends_at+interval '2 seconds' then 'closed' when t<m.ends_at+interval '4 seconds' then 'tally' when m.winner is null or t<m.ends_at+interval '6 seconds' then 'judging' when t<m.ends_at+interval '10 seconds' then 'result' else 'next' end;
 if m.winner is null then select count(*) filter(where side='left'),count(*) filter(where side='right') into lv,rv from play.votes where match_id=m.id; else lv:=m.left_votes;rv:=m.right_votes;end if;
 return jsonb_build_object('id',m.id,'phase',phase,'left',l.image,'right',r.image,'leftVotes',lv,'rightVotes',rv,'startsAt',coalesce(m.starts_at,t),'endsAt',coalesce(m.ends_at,t),'nextAt',m.next_at,
 'vote',(select side from play.votes where match_id=m.id and account_id=u),'canVote',u is not null and phase='live' and u<>l.account_id and u<>r.account_id and not exists(select 1 from play.votes where match_id=m.id and account_id=u),
 'votePolicy','locked','winner',case when phase in ('result','next') then m.winner else null end,'finalTally',m.winner is not null,
 'nextPair',case when n.id is null then null else jsonb_build_object('left',(select image from play.entries where id=n.left_entry),'right',(select image from play.entries where id=n.right_entry)) end);
end $$;
create function play.snapshot(k text,u uuid) returns jsonb language plpgsql volatile set search_path='' as $$
declare v jsonb; c play.config; s play.hive_sessions; e record; en play.entries; m play.matches; events jsonb:='[]';reason text; q jsonb;h bigint;cr bigint;
begin
 perform play.lock();
 if k not in ('hive','tournament') then raise exception 'invalid_kind'; end if;
 select * into c from play.config where singleton;
 cr:=play.credits(u);h:=play.honey(u);
 v:=jsonb_build_object('kind',k,'version',nextval('play.projection_version'),'serverNow',clock_timestamp(),'viewer',case when u is null then null else jsonb_build_object('id',u,'name',coalesce((select display_name from public.studio_profiles where id=u),'Dreamer'),'handle',coalesce((select handle from public.studio_profiles where id=u),'dreamer')) end,'wallet',jsonb_build_object('credits',cr::text,'honey',h::text));
 if k='hive' then
 select * into s from play.hive_sessions where account_id=u order by created_at desc limit 1;
 reason:=case when not coalesce(c.enabled,false) or not play.worker_ready(k) then 'closed' when cr<c.hive_fee then 'insufficient_credits' when s.id is not null and s.phase<>'complete' then 'closed' end;
 q:=case when c.singleton then play.quote_json(u,k,null,c.hive_fee,c.version,reason,c.honey_reward) else null end;
 return v||jsonb_build_object('quote',q,'styles',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description,'image',image) order by id),'[]') from play.styles where active),
 'session',case when s.id is null then null else play.session_json(s) end,'collection',(select coalesce(jsonb_agg(play.comb_json(x) order by x.created_at desc),'[]') from play.hive_sessions x where account_id=u and phase='complete'),
 'capabilities',jsonb_build_object('entry',u is not null and coalesce(c.enabled,false) and play.worker_ready(k),'recovery',u is not null));
 end if;
 for e in select p.*,b.title,b.capacity,b.closes_at,b.state,bp.entry_amount,a.balance pool_balance from play.events p join finance.battles b on b.id=p.id join finance.battle_pools bp on bp.battle_id=b.id and bp.asset='CREDITS' join finance.accounts a on a.id=bp.pool_account order by p.created_at desc loop
 select * into en from play.entries where event_id=e.id and account_id=u;
 select * into m from play.matches where event_id=e.id and ordinal=e.current_ordinal;
 reason:=case when not coalesce(c.enabled,false) or not play.worker_ready(k) or e.status<>'open' or clock_timestamp()>=e.closes_at or (select count(*) from play.entries where event_id=e.id)>=e.capacity or en.id is not null then 'closed'
 when not exists(select 1 from public.studio_profiles where id=u) then 'creator_required'
 when not exists(select 1 from public.studio_artworks a join public.studio_rooms r on r.id=a.room_id where a.user_id=u and r.visibility='public' and not r.archived) then 'no_artwork' when cr<e.entry_amount then 'insufficient_credits' end;
 q:=play.quote_json(u,k,e.id,e.entry_amount,e.rules_version,reason);
 events:=events||jsonb_build_array(jsonb_build_object('id',e.id,'title',e.title,'status',e.status,'entrants',(select count(*) from play.entries where event_id=e.id),'capacity',e.capacity,'entryFee',e.entry_amount::text,'startsAt',e.starts_at,'closesAt',e.closes_at,
 'prizePool',case when e.status in ('open','waiting','active') then e.pool_balance::text else null end,'rewardDescription','Round robin · win 2 points, tie 1. Equal totals rank by entry order. Public-room artwork only. No self-votes.','quote',q,
 'entry',case when en.id is null then null else jsonb_build_object('id',en.id,'image',en.image,'selectionStatus','locked') end,'match',case when m.id is null or e.status in ('complete','cancelled') then null else play.match_json(m,u) end,
 'ranking',play.ranking(e.id),'history',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'left',l.image,'right',r.image,'winner',x.winner,'leftVotes',x.left_votes,'rightVotes',x.right_votes) order by x.ordinal),'[]') from play.matches x join play.entries l on l.id=x.left_entry join play.entries r on r.id=x.right_entry where x.event_id=e.id and x.winner is not null and clock_timestamp()>=x.ends_at+interval '6 seconds'),
 'result',en.result));
 end loop;
 return v||jsonb_build_object('events',events,'elo',case when u is null then null else play.elo(u) end,'capabilities',jsonb_build_object('entry',u is not null and coalesce(c.enabled,false) and play.worker_ready(k),'voting',u is not null and coalesce(c.enabled,false)));
end $$;
create function public.play_snapshot(p_kind text) returns jsonb language sql volatile security definer set search_path='' as $$ select play.snapshot(p_kind,auth.uid()) $$;

-- All command effects and receipts commit together. A rejected subtransaction rolls back every debit.
create function play.apply_command(k text,u uuid,p jsonb) returns void language plpgsql set search_path='' as $$
declare c play.config;q play.quotes;s play.hive_sessions;ev play.events;b finance.battles;en play.entries;m play.matches;im public.studio_artworks; ids uuid[];chosen uuid;sid uuid;tx uuid;eid uuid;bal bigint;el integer;v_direction text;choice jsonb;pairidx integer;
begin
 select * into c from play.config where singleton;
 if p->>'type'='enter' then
 if not coalesce(c.enabled,false) or not play.worker_ready(k) then raise exception 'ENTRY_CLOSED';end if;
 select * into q from play.quotes where id=(p->>'quoteId')::uuid and account_id=u and kind=k for update;
 if q.id is null or clock_timestamp()>=q.expires_at then raise exception 'QUOTE_EXPIRED';end if;
 if k='hive' then
 if q.config_version<>c.version or q.amount<>c.hive_fee then raise exception 'QUOTE_EXPIRED';end if;
 if exists(select 1 from play.hive_sessions where account_id=u and phase<>'complete') then raise exception 'SESSION_ACTIVE';end if;
 sid:=gen_random_uuid();
 tx:=finance.post('hive-entry:'||sid,finance.account('CREDITS','user',u::text,u),finance.account('CREDITS','fees','hive'),q.amount,'hive_entry');
 if clock_timestamp()>=q.expires_at then raise exception 'QUOTE_EXPIRED';end if;
 insert into play.hive_sessions(id,account_id,entry_amount,reward_amount,entry_transfer) values(sid,u,q.amount,c.honey_reward,tx);
 else
 select * into ev from play.events where id=(p->>'eventId')::uuid for update;
 if ev.id is null or q.event_id is distinct from ev.id or ev.status<>'open' then raise exception 'ENTRY_CLOSED';end if;
 if exists(select 1 from play.entries where event_id=ev.id and account_id=u) then raise exception 'SESSION_ACTIVE';end if;
 if not exists(select 1 from public.studio_profiles where id=u) then raise exception 'CREATOR_REQUIRED';end if;
 -- Public-room art is already visible. Private-room images never enter a public arena.
 select array_agg(a.id order by a.id) into ids from public.studio_artworks a join public.studio_rooms r on r.id=a.room_id where a.user_id=u and r.visibility='public' and not r.archived;
 if coalesce(cardinality(ids),0)=0 then raise exception 'NO_ELIGIBLE_ARTWORK';end if;
 -- UUID generated by PostgreSQL's CSPRNG supplies selection entropy; no client image parameter.
 chosen:=ids[1+mod(('x'||substr(replace(gen_random_uuid()::text,'-',''),1,12))::bit(48)::bigint,cardinality(ids))::integer];
 select * into im from public.studio_artworks where id=chosen for share;
 perform 1 from public.studio_rooms where id=im.room_id and visibility='public' and not archived for share;
 if not found then raise exception 'NO_ELIGIBLE_ARTWORK';end if;
 select * into b from finance.battles where id=ev.id for update;
 if q.amount<>(select entry_amount from finance.battle_pools where battle_id=ev.id and asset='CREDITS') then raise exception 'QUOTE_EXPIRED';end if;
 perform 1 from finance.accounts where id=finance.account('CREDITS','user',u::text,u) for update;
 bal:=play.credits(u);el:=play.elo(u);
 insert into play.admissions values(ev.id,u);
 eid:=finance.enter_battle(ev.id,'CREDITS');
 delete from play.admissions where event_id=ev.id and account_id=u;
 if clock_timestamp()>=q.expires_at then raise exception 'QUOTE_EXPIRED';end if;
 insert into play.entries(id,event_id,account_id,artwork_id,image,candidate_ids,balance_before,elo_before) values(eid,ev.id,u,im.id,
 jsonb_build_object('id',im.id,'artworkId',im.id,'url','/api/play/artworks/'||im.id,'title',left(im.prompt,100),'prompt',im.prompt,'creatorId',u,'creator',(select display_name from public.studio_profiles where id=u)),ids,bal,el);
 end if;
 elsif k='hive' then
 select * into s from play.hive_sessions where id=(p->>'sessionId')::uuid and account_id=u for update;
 if not found then raise exception 'STATE_CHANGED';end if;
 if p->>'type'='dream' then
 if s.phase<>'mode' then raise exception 'STATE_CHANGED';end if;
 if p->>'mode'='style' then
 select st.direction into v_direction from play.styles st where id=p->>'styleId' and active;
 if not found then raise exception 'STATE_CHANGED';end if;
 end if;
 update play.hive_sessions set phase='generating',mode=p->>'mode',style_id=case when p->>'mode'='style' then p->>'styleId' end,direction=v_direction,
 title=case when p->>'mode'='style' then (select name from play.styles where id=p->>'styleId') else 'A dream without a name' end where id=s.id;
 insert into play.hive_images(session_id,slot) select s.id,i from generate_series(0,7) i;
 elsif p->>'type'='begin_choices' then
 if s.phase<>'reveal' then raise exception 'STATE_CHANGED';end if;
 update play.hive_sessions set phase='choosing' where id=s.id;
 elsif p->>'type'='choose' then
 pairidx:=(p->>'pairIndex')::integer;
 if s.phase<>'choosing' or pairidx<>s.current_pair then raise exception 'PAIR_ALREADY_CHOSEN';end if;
 if not exists(select 1 from play.hive_images where session_id=s.id and id=(p->>'imageId')::uuid and slot/2=pairidx and state='ready') then raise exception 'STATE_CHANGED';end if;
 choice:=jsonb_build_object('pairIndex',pairidx,'imageId',p->>'imageId');
 update play.hive_sessions set choices=choices||jsonb_build_array(choice),current_pair=current_pair+1,phase=case when current_pair=3 then 'complete' else 'choosing' end,completed_at=case when current_pair=3 then clock_timestamp() end where id=s.id;
 -- Completion persists before the worker posts Honey. A pending reward is a real state.
 elsif p->>'type'='recover' then
 if s.phase<>'generation_failed' then raise exception 'RECOVERY_UNAVAILABLE';end if;
 update play.hive_images set state='queued',error=null where session_id=s.id and state='failed';
 update play.hive_sessions set phase='generating' where id=s.id;
 else raise exception 'INVALID_COMMAND';end if;
 elsif p->>'type'='vote' then
 if not coalesce(c.enabled,false) then raise exception 'VOTE_CLOSED';end if;
 select * into m from play.matches where id=(p->>'matchId')::uuid and event_id=(p->>'eventId')::uuid for update;
 if m.id is null or m.starts_at is null or clock_timestamp()<m.starts_at or clock_timestamp()>=m.ends_at or m.winner is not null then raise exception 'VOTE_CLOSED';end if;
 if exists(select 1 from play.entries where id in (m.left_entry,m.right_entry) and account_id=u) then raise exception 'VOTE_INELIGIBLE';end if;
 if exists(select 1 from play.votes where match_id=m.id and account_id=u) then raise exception 'VOTE_LOCKED';end if;
 insert into play.votes(match_id,account_id,side) values(m.id,u,p->>'side');
 -- Fence a cutoff crossed while waiting for any lock.
 if clock_timestamp()>=m.ends_at then raise exception 'VOTE_CLOSED';end if;
 elsif p->>'type'='recover' then
 if not exists(select 1 from play.entries where event_id=(p->>'eventId')::uuid and account_id=u) then raise exception 'RECOVERY_UNAVAILABLE';end if;
 else raise exception 'INVALID_COMMAND';end if;
end $$;
create function play.validate_command(k text,p jsonb) returns void language plpgsql set search_path='' as $$
declare fields text[];f text;
begin
 if k not in ('hive','tournament') or jsonb_typeof(p)<>'object' or octet_length(p::text)>4096 or jsonb_typeof(p->'expectedVersion')<>'number' or (p->>'expectedVersion')!~'^[0-9]{1,16}$' then raise exception 'INVALID_COMMAND';end if;
 fields:=case when p->>'type'='enter' then case when k='hive' then array['quoteId'] else array['quoteId','eventId'] end
 when k='hive' and p->>'type'='dream' and p->>'mode' in ('style','chaos') then case when p->>'mode'='style' then array['sessionId','mode','styleId'] else array['sessionId','mode'] end
 when k='hive' and p->>'type'='begin_choices' then array['sessionId']
 when k='hive' and p->>'type'='choose' then array['sessionId','pairIndex','imageId']
 when p->>'type'='recover' then case when k='hive' then array['sessionId'] else array['eventId'] end
 when k='tournament' and p->>'type'='vote' then array['eventId','matchId','side'] end;
 if fields is null or not p ?& (fields||array['id','expectedVersion','type']) or exists(select 1 from jsonb_object_keys(p) x where not x=any(fields||array['id','expectedVersion','type'])) then raise exception 'INVALID_COMMAND';end if;
 foreach f in array fields||array['id'] loop
 if f='id' or (right(f,2)='Id' and f<>'styleId') then
 if jsonb_typeof(p->f)<>'string' or p->>f !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_COMMAND';end if;
 end if;
 end loop;
 if p->>'type'='choose' and (jsonb_typeof(p->'pairIndex')<>'number' or p->>'pairIndex' !~ '^[0-3]$') then raise exception 'INVALID_COMMAND';end if;
 if p->>'type'='vote' and p->>'side' not in ('left','right') then raise exception 'INVALID_COMMAND';end if;
 if p->>'mode'='style' and (jsonb_typeof(p->'styleId')<>'string' or length(p->>'styleId') not between 1 and 80) then raise exception 'INVALID_COMMAND';end if;
end $$;
create function public.play_command(p_kind text,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();old play.receipts;err text;rid uuid;
begin
 if u is null then raise exception 'authentication_required';end if;
 perform play.validate_command(p_kind,p_command);
 perform play.lock();rid:=(p_command->>'id')::uuid;
 select * into old from play.receipts where account_id=u and kind=p_kind and id=rid;
 if found then
 if old.payload<>p_command and old.payload<>'{"receiptOnly":true}'::jsonb then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 else
 if (select count(*) from play.receipts where account_id=u and created_at>clock_timestamp()-interval '1 minute')>=60 then raise exception 'RATE_LIMITED';end if;
 begin perform play.apply_command(p_kind,u,p_command);
 exception when others then
 if sqlstate='P0001' then err:=sqlerrm;else raise;end if;
 end;
 insert into play.receipts(account_id,kind,id,payload,status,error) values(u,p_kind,rid,p_command,case when err is null then 'accepted' else 'rejected' end,err) returning * into old;
 end if;
 return jsonb_build_object('requestId',rid,'status',old.status,'snapshot',play.snapshot(p_kind,u))||case when old.error is null then '{}'::jsonb else jsonb_build_object('error',jsonb_build_object('code',old.error,'message',case old.error when 'insufficient_funds' then 'Not enough Credits. Nothing was charged.' when 'NO_ELIGIBLE_ARTWORK' then 'Create an image in a public room before entering.' when 'VOTE_LOCKED' then 'Your vote is already locked.' when 'VOTE_CLOSED' then 'Voting has closed.' when 'SESSION_ACTIVE' then 'Resume your existing entry.' when 'CREATOR_REQUIRED' then 'Set up your creator profile first.' else 'This action was not accepted. Refresh and try again.' end)) end;
end $$;
create function public.play_receipt(p_kind text,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();r play.receipts;
begin
 if u is null then raise exception 'authentication_required';end if;
 perform play.lock();
 if p_kind not in ('hive','tournament') or p_id is null then raise exception 'INVALID_COMMAND';end if;
 -- Acquiring the same transaction lock proves no earlier command is still committing.
 -- A tombstone rejects a later-arriving POST, making an absent receipt safe to release.
 insert into play.receipts(account_id,kind,id,payload,status,error) values(u,p_kind,p_id,'{"receiptOnly":true}','rejected','NOT_APPLIED') on conflict do nothing;
 select * into r from play.receipts where account_id=u and kind=p_kind and id=p_id;
 return jsonb_build_object('requestId',p_id,'status',r.status,'snapshot',play.snapshot(p_kind,u))||case when r.error is null then '{}'::jsonb else jsonb_build_object('error',jsonb_build_object('code',r.error,'message','The action was not applied. You can try again.')) end;
end $$;
-- Service-only scheduler: no browser can create events, finish jobs, rule a match or post Honey.
create function public.play_tick() returns void language plpgsql security definer set search_path='' as $$
declare e play.events;s play.hive_sessions;m play.matches;n integer;ranked uuid[];r record;award bigint;v_now timestamptz;
begin
 perform play.lock();v_now:=clock_timestamp();
 -- A crash after provider dispatch is unknown, never silently retryable.
 update play.hive_images set state=case when state='dispatched' then 'unknown' else 'queued' end,error=case when state='dispatched' then 'Provider outcome requires reconciliation.' end where state in ('claimed','dispatched') and lease_until<v_now;
 for s in select * from play.hive_sessions where phase in ('generating','generation_failed','generation_unknown') loop
 update play.hive_sessions set phase=case when (select count(*) from play.hive_images where session_id=s.id and state='ready')=8 then 'reveal' when exists(select 1 from play.hive_images where session_id=s.id and state='unknown') then 'generation_unknown' when exists(select 1 from play.hive_images where session_id=s.id and state='failed') then 'generation_failed' else 'generating' end where id=s.id;
 end loop;
 for s in select * from play.hive_sessions where phase='complete' and not exists(select 1 from play.honey_ledger h where h.session_id=play.hive_sessions.id) order by completed_at loop
 insert into play.honey_ledger(session_id,account_id,amount,balance_after) values(s.id,s.account_id,s.reward_amount,play.honey(s.account_id)+s.reward_amount) on conflict do nothing;
 end loop;
 for e in select * from play.events where status not in ('complete','cancelled') order by created_at for update loop
 if e.status='open' and v_now>=(select closes_at from finance.battles where id=e.id) then
 update play.events set status='waiting' where id=e.id; e.status:='waiting';
 end if;
 if e.status='waiting' and v_now>=e.starts_at then
 select count(*) into n from play.entries where event_id=e.id;
 if n<2 then
 perform finance.cancel_battle(e.id);
 update play.events set status='cancelled' where id=e.id;
 update play.entries en set result=jsonb_build_object('placement',null,'elo',jsonb_build_object('status','settled','before',elo_before,'after',play.elo(account_id)),'credits',jsonb_build_object('status','settled','beforeEntry',balance_before::text,'entry',fe.amount::text,'award',fe.amount::text,'net','0','after',play.credits(account_id)::text)) from finance.entries fe where en.event_id=e.id and fe.id=en.id;
 continue;
 end if;
 perform finance.lock_battle(e.id);
 insert into play.matches(event_id,ordinal,left_entry,right_entry)
 select e.id,(row_number() over(order by l.created_at,l.id,re.created_at,re.id)-1)::integer,l.id,re.id from finance.entries l join finance.entries re on re.battle_id=l.battle_id and (l.created_at,l.id)<(re.created_at,re.id) where l.battle_id=e.id;
 update play.matches set starts_at=v_now+interval '3 seconds',ends_at=v_now+make_interval(secs=>3+e.vote_seconds),next_at=v_now+make_interval(secs=>23+e.vote_seconds) where event_id=e.id and ordinal=0;
 update play.events set status='active' where id=e.id;e.status:='active';
 end if;
 if e.status='active' then
 select * into m from play.matches where event_id=e.id and ordinal=e.current_ordinal for update;
 if m.ends_at<=v_now and m.winner is null then
 select count(*) filter(where side='left'),count(*) filter(where side='right') into m.left_votes,m.right_votes from play.votes where match_id=m.id and created_at<m.ends_at;
 update play.matches set left_votes=m.left_votes,right_votes=m.right_votes,winner=case when m.left_votes>m.right_votes then 'left' when m.right_votes>m.left_votes then 'right' else 'tie' end where id=m.id;
 end if;
 if m.next_at<=v_now then
 if exists(select 1 from play.matches where event_id=e.id and ordinal=e.current_ordinal+1) then
 update play.matches set starts_at=v_now+interval '3 seconds',ends_at=v_now+make_interval(secs=>3+e.vote_seconds),next_at=v_now+make_interval(secs=>23+e.vote_seconds) where event_id=e.id and ordinal=e.current_ordinal+1;
 update play.events set current_ordinal=current_ordinal+1 where id=e.id;
 else
 -- Persist results before settlement; a ledger outage must not hide confirmed standings.
 select array_agg((x->>'creatorId')::uuid order by (x->>'rank')::integer) into ranked from jsonb_array_elements(play.ranking(e.id)) x;
 update play.entries en set result=jsonb_build_object('placement',array_position(ranked,en.account_id),'elo',jsonb_build_object('status','pending','before',en.elo_before,'after',null),
 'credits',jsonb_build_object('status','pending','beforeEntry',en.balance_before::text,'entry',f.amount::text,'award',null,'net',null,'after',null)) from finance.entries f where en.event_id=e.id and f.id=en.id;
 update play.events set status='complete' where id=e.id;
 end if;
 end if;
 end if;
 end loop;
 for e in select * from play.events where status='complete' and exists(select 1 from play.entries en where en.event_id=play.events.id and en.result->'credits'->>'status'='pending') loop
 begin
 select array_agg((x->>'creatorId')::uuid order by (x->>'rank')::integer) into ranked from jsonb_array_elements(play.ranking(e.id)) x;
 perform finance.settle_battle(e.id,ranked);
 for r in select en.*,f.amount from play.entries en join finance.entries f on f.id=en.id where en.event_id=e.id loop
 select coalesce(sum(base_amount+bonus_amount),0)::bigint into award from finance.awards where battle_id=e.id and user_id=r.account_id and asset='CREDITS';
 update play.entries set result=jsonb_build_object('placement',array_position(ranked,r.account_id),'elo',jsonb_build_object('status','settled','before',r.elo_before,'after',play.elo(r.account_id)),
 'credits',jsonb_build_object('status','settled','beforeEntry',r.balance_before::text,'entry',r.amount::text,'award',award::text,'net',(award-r.amount)::text,'after',play.credits(r.account_id)::text)) where id=r.id;
 end loop;
 delete from play.worker_errors where entity_id=e.id;
 exception when others then
 insert into play.worker_errors(entity_id,code,last_seen) values(e.id,sqlstate,clock_timestamp()) on conflict(entity_id) do update set code=excluded.code,last_seen=excluded.last_seen;
 end;
 end loop;
end $$;
create function public.play_configure(p_fee bigint,p_reward bigint,p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$ begin
 perform play.lock();insert into play.config(singleton,hive_fee,honey_reward,enabled) values(true,p_fee,p_reward,p_enabled) on conflict(singleton) do update set hive_fee=p_fee,honey_reward=p_reward,enabled=p_enabled,version=play.config.version+1;
end $$;
create function public.play_create_event(p_id uuid,p_title text,p_fee bigint,p_capacity integer,p_opens timestamptz,p_starts timestamptz,p_vote_seconds integer) returns uuid language plpgsql security definer set search_path='' as $$
begin
 perform play.lock();
 if p_capacity not between 2 and 16 or p_starts<=p_opens or p_vote_seconds not between 15 and 300 then raise exception 'invalid_event';end if;
 perform finance.create_battle_relational(p_id,'arena-'||p_id,p_title,p_capacity,p_opens,p_starts,array[row('CREDITS',p_fee,0,array[6000,3000,1000])::finance.battle_pool_spec]);
 insert into play.events(id,starts_at,vote_seconds) values(p_id,p_starts,p_vote_seconds);
 perform finance.open_battle(p_id);return p_id;
end $$;
create function public.play_claim_image() returns jsonb language plpgsql security definer set search_path='' as $$
declare i play.hive_images;s play.hive_sessions;token uuid:=gen_random_uuid();
begin
 perform play.lock();
 select im.* into i from play.hive_images im join play.hive_sessions hs on hs.id=im.session_id where im.state='queued' and hs.phase='generating'
 and (hs.direction is not null or im.slot=0) order by hs.created_at,im.slot for update of im skip locked limit 1;
 if not found then return null;end if;
 select * into s from play.hive_sessions where id=i.session_id;
 update play.hive_images set state='claimed',lease_token=token,lease_until=clock_timestamp()+interval '10 minutes',attempts=attempts+1,updated_at=clock_timestamp() where id=i.id;
 return jsonb_build_object('id',i.id,'sessionId',s.id,'accountId',s.account_id,'slot',i.slot,'mode',s.mode,'direction',s.direction,'token',token);
end $$;
create function public.play_image_step(p_id uuid,p_token uuid,p_step text,p_value text default null) returns void language plpgsql security definer set search_path='' as $$
declare i play.hive_images;
begin
 perform play.lock();select * into i from play.hive_images where id=p_id for update;
 if i.lease_token is distinct from p_token or i.lease_until<=clock_timestamp() or i.state not in ('claimed','dispatched') then raise exception 'lease_lost';end if;
 if p_step='dispatch' and i.state='claimed' then
 update play.hive_images set state='dispatched',prompt=p_value where id=i.id;
 elsif p_step='direction' and i.state='dispatched' and length(p_value) between 20 and 4000 then
 update play.hive_sessions set direction=p_value where id=i.session_id and direction is null;
 update play.hive_images set state='queued',lease_token=null,lease_until=null where id=i.id;
 elsif p_step='ready' and i.state='dispatched' then
 if p_value<>(select account_id::text||'/'||i.id||'.png' from play.hive_sessions where id=i.session_id) then raise exception 'invalid_path';end if;
 update play.hive_images set state='ready',storage_path=p_value,title='Vision '||(slot+1),updated_at=clock_timestamp() where id=i.id;
 elsif p_step in ('failed','unknown') then
 if i.state='dispatched' and p_step='failed' then raise exception 'outcome_uncertain';end if;
 update play.hive_images set state=p_step,error=left(p_value,200),updated_at=clock_timestamp() where id=i.id;
 else raise exception 'invalid_step';end if;
end $$;
-- Reconcile a known stored artifact after a crash. Worker verifies R2 existence before this RPC.
create function public.play_reconcile_image(p_id uuid,p_path text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform play.lock();
 update play.hive_images i set state='ready',storage_path=p_path,title='Vision '||(slot+1),updated_at=clock_timestamp() from play.hive_sessions s where s.id=i.session_id and i.id=p_id and i.state='unknown' and p_path=s.account_id::text||'/'||i.id||'.png';
 if not found then raise exception 'reconciliation_unavailable';end if;
end $$;
create function public.play_unknown_images() returns jsonb language sql stable security definer set search_path='' as $$ select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'path',s.account_id::text||'/'||i.id||'.png')),'[]') from play.hive_images i join play.hive_sessions s on s.id=i.session_id where i.state='unknown' $$;
create function public.play_image_path(p_id uuid,p_artwork boolean default false) returns text language sql stable security definer set search_path='' as $$
 select case when p_artwork then (select a.storage_path from public.studio_artworks a where a.id=p_id and exists(select 1 from play.entries where artwork_id=a.id))
 else (select i.storage_path from play.hive_images i join play.hive_sessions s on s.id=i.session_id where i.id=p_id and s.account_id=auth.uid() and i.state='ready') end
$$;
create function public.play_worker_heartbeat(p_generation_ready boolean) returns void language sql security definer set search_path='' as $$ insert into play.worker_health values(true,clock_timestamp(),p_generation_ready) on conflict(singleton) do update set last_seen=excluded.last_seen,generation_ready=excluded.generation_ready $$;
-- Manual retry requires provider evidence that no image was produced. Stored images use reconciliation instead.
create function public.play_resolve_generation(p_id uuid,p_evidence text) returns void language plpgsql security definer set search_path='' as $$ begin
 perform play.lock();
 if length(p_evidence) not between 20 and 2000 or p_evidence is null then raise exception 'evidence_required';end if;
 update play.hive_images set state='failed',error='Confirmed safe to retry this missing image.' where id=p_id and state='unknown';
 if not found then raise exception 'reconciliation_unavailable';end if;
 insert into play.recovery_audit(image_id,evidence) values(p_id,p_evidence);
end $$;
create function play.immutable() returns trigger language plpgsql set search_path='' as $$ begin raise exception 'immutable_game_receipt';end $$;
create trigger immutable_honey before update or delete on play.honey_ledger for each row execute function play.immutable();
create trigger immutable_votes before update or delete on play.votes for each row execute function play.immutable();
create trigger immutable_receipts before update or delete on play.receipts for each row execute function play.immutable();
create trigger immutable_recovery_audit before update or delete on play.recovery_audit for each row execute function play.immutable();
-- Lock every private helper and public worker RPC down explicitly (Supabase grants defaults).
revoke all on all functions in schema play from public,anon,authenticated;
revoke all on all tables in schema play from public,anon,authenticated;
revoke all on all sequences in schema play from public,anon,authenticated;
do $$ declare r record; begin
 for r in select oid::regprocedure sig from pg_proc where pronamespace='public'::regnamespace and proname like 'play_%' loop
 execute format('revoke all on function %s from public,anon,authenticated',r.sig);
 execute format('grant execute on function %s to service_role',r.sig);
 end loop;
end $$;
grant execute on function public.play_snapshot(text),public.play_image_path(uuid,boolean) to anon,authenticated;
grant execute on function public.play_command(text,jsonb),public.play_receipt(text,uuid) to authenticated;
commit;
