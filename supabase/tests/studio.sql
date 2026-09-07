begin;
insert into auth.users(id) values('38000000-0000-4000-8000-000000000001'),('38000000-0000-4000-8000-000000000002');
insert into public.studio_profiles(id,handle,display_name) values('38000000-0000-4000-8000-000000000001','alice_studio','Alice'),('38000000-0000-4000-8000-000000000002','bob_studio','Bob');
set local role authenticated;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000001',true);
insert into public.studio_rooms(id,slug,title,owner_id,visibility) values('38000000-0000-4000-8000-000000000003','private-test','Private','38000000-0000-4000-8000-000000000001','private') returning id;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.studio_room_cards where slug='private-test') then raise exception 'Private room leaked'; end if;
 begin
 insert into public.studio_members(room_id,user_id) values('38000000-0000-4000-8000-000000000003',auth.uid());
 raise exception 'Unauthorized join accepted'; exception when insufficient_privilege then null; end;
 begin
 perform public.studio_reserve_generation('38000000-0000-4000-8000-000000000004','38000000-0000-4000-8000-000000000003','test',null);
 raise exception 'Unauthorized generation accepted'; exception when raise_exception then if sqlerrm<>'Join an active room first' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000001',true);
insert into public.studio_invitations(id,room_id,invited_user_id) values('38000000-0000-4000-8000-000000000005','38000000-0000-4000-8000-000000000003','38000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000002',true);
select public.studio_accept_invitation('38000000-0000-4000-8000-000000000005');
select public.studio_reserve_generation('38000000-0000-4000-8000-000000000004','38000000-0000-4000-8000-000000000003','test',null);
select public.studio_reserve_generation('38000000-0000-4000-8000-000000000004','38000000-0000-4000-8000-000000000003','test',null);
do $$ begin
 if (select count(*) from public.studio_generations)<>1 then raise exception 'Duplicate request';end if;
 begin
 perform public.studio_finish_generation('38000000-0000-4000-8000-000000000004','fake');raise exception 'Client forged result';
 exception when insufficient_privilege then null;end;
 begin
 perform public.studio_reserve_generation('38000000-0000-4000-8000-000000000004','38000000-0000-4000-8000-000000000003','different',null);
 raise exception 'Request conflict accepted'; exception when raise_exception then if sqlerrm<>'Request key conflict' then raise;end if;end;
end $$;
reset role;
update public.studio_generations set claimed_at=now() where id='38000000-0000-4000-8000-000000000004';
set local role service_role;
select public.studio_finish_generation('38000000-0000-4000-8000-000000000004','38000000-0000-4000-8000-000000000002/38000000-0000-4000-8000-000000000004.png');
select public.studio_finish_generation('38000000-0000-4000-8000-000000000004','38000000-0000-4000-8000-000000000002/38000000-0000-4000-8000-000000000004.png');
reset role;
do $$begin if(select count(*) from public.studio_artworks)<>1 then raise exception 'Duplicate result';end if;end $$;
insert into storage.objects(bucket_id,name) values('studio-artworks','38000000-0000-4000-8000-000000000002/38000000-0000-4000-8000-000000000004.png');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if exists(select 1 from public.studio_artworks) or exists(select 1 from public.studio_artwork_cards) then raise exception 'Private artwork leaked';end if;
 if exists(select 1 from storage.objects) then raise exception 'Private image leaked';end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000002',true);
insert into public.studio_likes(artwork_id,user_id) select id,auth.uid() from public.studio_artworks;
insert into public.studio_artwork_bookmarks(artwork_id,user_id) select id,auth.uid() from public.studio_artworks;
-- Public release is explicit, author-only and reversible.
do $$begin if not exists(select 1 from public.studio_artwork_cards where liked and bookmarked and like_count=1) then raise exception 'Card personalization missing';end if;end $$;
insert into public.studio_publications(artwork_id,user_id) select id,auth.uid() from public.studio_artworks;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$begin if not exists(select 1 from public.studio_artwork_cards where publication is not null and not liked and not bookmarked and like_count=1) or exists(select 1 from storage.objects) then raise exception 'Published metadata unavailable or legacy storage leaked';end if;end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000002',true);
delete from public.studio_publications where user_id=auth.uid();
select public.studio_stage('38000000-0000-4000-8000-000000000003','38000000-0000-4000-8000-000000000010','join',null);
do $$begin
 begin perform public.studio_stage('38000000-0000-4000-8000-000000000003','38000000-0000-4000-8000-000000000010','promote',auth.uid());raise exception 'Self promotion accepted';
 exception when raise_exception then if sqlerrm<>'Only the room owner manages speakers' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000001',true);
select public.studio_stage('38000000-0000-4000-8000-000000000003','38000000-0000-4000-8000-000000000011','join',null);
select public.studio_stage('38000000-0000-4000-8000-000000000003','38000000-0000-4000-8000-000000000011','promote','38000000-0000-4000-8000-000000000002');
insert into public.studio_favors(artwork_id,user_id) select id,auth.uid() from public.studio_artworks;
insert into public.studio_signals(sender_session,recipient_session,payload) values('38000000-0000-4000-8000-000000000011','38000000-0000-4000-8000-000000000010','{"type":"offer","sdp":"fixture"}');
do $$begin if exists(select 1 from public.studio_signals) then raise exception 'Sender can read recipient signals';end if;end $$;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000002',true);
do $$begin
 if not exists(select 1 from public.studio_presence where user_id=auth.uid() and role='speaker') then raise exception 'Speaker promotion missing';end if;
 if not exists(select 1 from public.studio_signals) then raise exception 'Recipient cannot read signal';end if;
end $$;
delete from public.studio_members where room_id='38000000-0000-4000-8000-000000000003' and user_id=auth.uid();
do $$begin
 if exists(select 1 from public.studio_artworks) or exists(select 1 from public.studio_artwork_bookmarks) or exists(select 1 from storage.objects) then raise exception 'Revoked access leaked';end if;
end $$;
rollback;
