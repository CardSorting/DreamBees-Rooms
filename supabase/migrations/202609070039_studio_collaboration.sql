begin;
create table public.studio_presets (
 id uuid primary key default gen_random_uuid(),room_id uuid not null references public.studio_rooms(id) on delete cascade,
 title text not null check(length(title) between 1 and 100),prompt text not null check(length(prompt) between 1 and 12000),created_at timestamptz not null default now()
);
create table public.studio_publications (
 artwork_id uuid primary key references public.studio_artworks(id) on delete cascade,user_id uuid not null references public.studio_profiles(id),
 category text not null default 'General' check(length(category) between 1 and 80),note text not null default '' check(length(note)<=2000),created_at timestamptz not null default now()
);
create table public.studio_favors (
 artwork_id uuid primary key references public.studio_artworks(id) on delete cascade,user_id uuid not null references public.studio_profiles(id),created_at timestamptz not null default now()
);
create or replace function public.studio_art_read(a uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.studio_artworks where id=a and public.studio_can_read(room_id)) or exists(select 1 from public.studio_publications where artwork_id=a) $$;
drop policy artworks_read on public.studio_artworks;
create policy artworks_read on public.studio_artworks for select using(public.studio_art_read(id));
drop policy studio_storage_read on storage.objects;
create policy studio_storage_read on storage.objects for select to anon,authenticated using(bucket_id='studio-artworks' and exists(select 1 from public.studio_artworks where storage_path=name and public.studio_art_read(id)));
create table public.studio_presence (
 room_id uuid references public.studio_rooms(id) on delete cascade,user_id uuid references public.studio_profiles(id) on delete cascade,
 session_id uuid not null unique,role text not null check(role in ('host','speaker','listener')),raised_hand boolean not null default false,
 last_seen timestamptz not null default now(),created_at timestamptz not null default now(),primary key(room_id,user_id)
);
create table public.studio_signals (
 id uuid primary key default gen_random_uuid(),sender_session uuid not null references public.studio_presence(session_id) on delete cascade,
 recipient_session uuid not null references public.studio_presence(session_id) on delete cascade,
 payload jsonb not null check(octet_length(payload::text)<=32000),created_at timestamptz not null default now()
);
create index studio_signals_recipient on public.studio_signals(recipient_session,created_at);
do $$declare t text;begin foreach t in array array['presets','publications','favors','presence','signals'] loop
 execute format('alter table public.studio_%I enable row level security',t);
 execute format('revoke all on public.studio_%I from anon,authenticated',t);
 execute format('grant select on public.studio_%I to anon,authenticated',t);
 execute format('grant all on public.studio_%I to service_role',t);
 end loop;end $$;
grant insert,delete on public.studio_presets,public.studio_publications,public.studio_favors,public.studio_signals to authenticated;
create policy presets_read on public.studio_presets for select using(public.studio_can_read(room_id));
create policy presets_insert on public.studio_presets for insert to authenticated with check(exists(select 1 from public.studio_rooms where id=room_id and owner_id=auth.uid()));
create policy presets_delete on public.studio_presets for delete to authenticated using(exists(select 1 from public.studio_rooms where id=room_id and owner_id=auth.uid()));
create policy publications_read on public.studio_publications for select using(true);
create policy publications_insert on public.studio_publications for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.studio_artworks where id=artwork_id and user_id=auth.uid()));
create policy publications_delete on public.studio_publications for delete to authenticated using(user_id=auth.uid());
create policy favors_read on public.studio_favors for select using(public.studio_art_read(artwork_id));
create policy favors_insert on public.studio_favors for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.studio_artworks a join public.studio_rooms r on r.id=a.room_id where a.id=artwork_id and r.owner_id=auth.uid() and a.user_id<>auth.uid()));
create policy favors_delete on public.studio_favors for delete to authenticated using(user_id=auth.uid());
create policy presence_read on public.studio_presence for select using(public.studio_can_read(room_id) and last_seen>now()-interval '45 seconds');
create policy signals_read on public.studio_signals for select to authenticated using(exists(select 1 from public.studio_presence where session_id=recipient_session and user_id=auth.uid() and public.studio_can_write(room_id)));
create policy signals_insert on public.studio_signals for insert to authenticated with check(exists(select 1 from public.studio_presence s join public.studio_presence r on s.room_id=r.room_id where s.session_id=sender_session and s.user_id=auth.uid() and r.session_id=recipient_session and public.studio_can_write(s.room_id)));
create policy signals_delete on public.studio_signals for delete to authenticated using(exists(select 1 from public.studio_presence where session_id=recipient_session and user_id=auth.uid()));
create function public.studio_stage(p_room uuid,p_session uuid,p_action text,p_target uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare owner uuid;begin
 if not public.studio_can_write(p_room) then raise exception 'Join an active room first';end if;
 select owner_id into owner from public.studio_rooms where id=p_room;
 perform pg_advisory_xact_lock(hashtextextended(p_room::text,39));
 delete from public.studio_presence where room_id=p_room and last_seen<now()-interval '45 seconds';
 delete from public.studio_signals where created_at<now()-interval '2 minutes';
 if p_action='join' then
 if (select count(*) from public.studio_presence where room_id=p_room)>=8 then raise exception 'Audio room is full';end if;
 delete from public.studio_presence where room_id=p_room and user_id=auth.uid();
 insert into public.studio_presence(room_id,user_id,session_id,role) values(p_room,auth.uid(),p_session,case when owner=auth.uid() then 'host' when owner is null then 'speaker' else 'listener' end);
 elsif p_action='heartbeat' then update public.studio_presence set last_seen=now() where room_id=p_room and user_id=auth.uid() and session_id=p_session;
 elsif p_action='leave' then delete from public.studio_presence where room_id=p_room and user_id=auth.uid() and session_id=p_session;
 elsif p_action='raise' then update public.studio_presence set raised_hand=not raised_hand where room_id=p_room and user_id=auth.uid() and session_id=p_session;
 elsif p_action in ('promote','demote') then
 if owner is distinct from auth.uid() then raise exception 'Only the room owner manages speakers';end if;
 update public.studio_presence set role=case when p_action='promote' then 'speaker' else 'listener' end,raised_hand=false where room_id=p_room and user_id=p_target and user_id<>owner;
 else raise exception 'Invalid stage action';end if;
end $$;
revoke all on function public.studio_stage(uuid,uuid,text,uuid) from public,anon;
grant execute on function public.studio_stage(uuid,uuid,text,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
