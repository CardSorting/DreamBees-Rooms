begin;
-- Studio is intentionally independent of finance and all frozen battle tables.
create table public.studio_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 handle text not null unique check(handle ~ '^[a-zA-Z0-9_]{3,32}$'),
 display_name text not null check(length(display_name) between 1 and 80),
 bio text not null default '' check(length(bio)<=2000), created_at timestamptz not null default now()
);
create unique index studio_profiles_handle_ci on public.studio_profiles(lower(handle));
create table public.studio_rooms (
 id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
 owner_id uuid references public.studio_profiles(id), title text not null check(length(title) between 1 and 120),
 description text not null default '' check(length(description)<=4000), visibility text not null default 'public' check(visibility in ('public','private')),
 style_prompt text not null default '' check(length(style_prompt)<=4000), archived boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.studio_members (
 room_id uuid references public.studio_rooms(id) on delete cascade, user_id uuid references public.studio_profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(room_id,user_id)
);
create index studio_members_user on public.studio_members(user_id);
create function public.studio_can_read(r uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.studio_rooms where id=r and (visibility='public' or owner_id=auth.uid()))
 or exists(select 1 from public.studio_members where room_id=r and user_id=auth.uid()) $$;
create function public.studio_can_write(r uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.studio_rooms where id=r and not archived and
 (owner_id=auth.uid() or exists(select 1 from public.studio_members where room_id=r and user_id=auth.uid()))) $$;
create table public.studio_invitations (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.studio_rooms(id) on delete cascade,
 invited_user_id uuid not null references public.studio_profiles(id) on delete cascade,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '7 days', unique(room_id,invited_user_id)
);
create table public.studio_generations (
 id uuid primary key, user_id uuid not null references public.studio_profiles(id), room_id uuid not null references public.studio_rooms(id),
 prompt text not null check(length(prompt) between 1 and 12000), effective_prompt text not null,
 model text not null default 'openai-gpt-image-2' check(model='openai-gpt-image-2'),
 size text not null default '1024x1024' check(size='1024x1024'),
 parent_id uuid, status text not null default 'running' check(status in ('running','succeeded','failed','unknown')),
 error text, created_at timestamptz not null default now(), completed_at timestamptz,
 unique(id,room_id,user_id)
);
create index studio_generations_user_time on public.studio_generations(user_id,created_at desc);
create table public.studio_artworks (
 id uuid primary key default gen_random_uuid(), generation_id uuid not null unique,
 room_id uuid not null references public.studio_rooms(id), user_id uuid not null references public.studio_profiles(id),
 parent_id uuid references public.studio_artworks(id), prompt text not null, storage_path text not null unique,
 created_at timestamptz not null default now(),
 foreign key(generation_id,room_id,user_id) references public.studio_generations(id,room_id,user_id)
);
alter table public.studio_generations add foreign key(parent_id) references public.studio_artworks(id);
create index studio_artworks_room_time on public.studio_artworks(room_id,created_at desc);
create index studio_artworks_user on public.studio_artworks(user_id);
create index studio_artworks_parent on public.studio_artworks(parent_id);
create table public.studio_comments (
 id uuid primary key default gen_random_uuid(), artwork_id uuid not null references public.studio_artworks(id) on delete cascade,
 user_id uuid not null references public.studio_profiles(id) on delete cascade, body text not null check(length(trim(body)) between 1 and 4000), created_at timestamptz not null default now()
);
create index studio_comments_art on public.studio_comments(artwork_id,created_at);
create table public.studio_messages (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.studio_rooms(id) on delete cascade,
 user_id uuid not null references public.studio_profiles(id) on delete cascade, body text not null check(length(trim(body)) between 1 and 4000), created_at timestamptz not null default now()
);
create index studio_messages_room on public.studio_messages(room_id,created_at desc);
create table public.studio_likes (
 artwork_id uuid references public.studio_artworks(id) on delete cascade, user_id uuid references public.studio_profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(artwork_id,user_id)
);
create table public.studio_artwork_bookmarks (
 artwork_id uuid references public.studio_artworks(id) on delete cascade, user_id uuid references public.studio_profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(artwork_id,user_id)
);
create table public.studio_room_bookmarks (
 room_id uuid references public.studio_rooms(id) on delete cascade, user_id uuid references public.studio_profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(room_id,user_id)
);
create table public.studio_follows (
 user_id uuid references public.studio_profiles(id) on delete cascade, followed_id uuid references public.studio_profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,followed_id), check(user_id<>followed_id)
);
create function public.studio_art_read(a uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.studio_artworks where id=a and public.studio_can_read(room_id)) $$;
-- Revoke default Supabase grants explicitly; grant only supported mutations.
do $$ declare t text; begin
 foreach t in array array['profiles','rooms','members','invitations','generations','artworks','comments','messages','likes','artwork_bookmarks','room_bookmarks','follows'] loop
 execute format('alter table public.studio_%I enable row level security',t);
 execute format('revoke all on public.studio_%I from anon, authenticated',t);
 execute format('grant select on public.studio_%I to anon, authenticated',t);
 execute format('grant all on public.studio_%I to service_role',t);
 end loop;
end $$;
grant insert,update on public.studio_profiles to authenticated;
grant insert on public.studio_rooms to authenticated;
grant update(title,description,style_prompt,archived) on public.studio_rooms to authenticated;
grant insert,delete on public.studio_members,public.studio_invitations,public.studio_comments,public.studio_messages,public.studio_likes,public.studio_artwork_bookmarks,public.studio_room_bookmarks,public.studio_follows to authenticated;
create policy profiles_read on public.studio_profiles for select using(true);
create policy profiles_insert on public.studio_profiles for insert to authenticated with check(id=auth.uid());
create policy profiles_update on public.studio_profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy rooms_read on public.studio_rooms for select using(public.studio_can_read(id));
create policy rooms_insert on public.studio_rooms for insert to authenticated with check(owner_id=auth.uid());
create policy rooms_update on public.studio_rooms for update to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy members_read on public.studio_members for select using(public.studio_can_read(room_id));
create policy members_join on public.studio_members for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.studio_rooms where id=room_id and visibility='public' and not archived));
create policy members_leave on public.studio_members for delete to authenticated using(user_id=auth.uid() or exists(select 1 from public.studio_rooms where id=room_id and owner_id=auth.uid()));
create policy invitations_read on public.studio_invitations for select to authenticated using(invited_user_id=auth.uid() or exists(select 1 from public.studio_rooms where id=room_id and owner_id=auth.uid()));
create policy invitations_create on public.studio_invitations for insert to authenticated with check(exists(select 1 from public.studio_rooms where id=room_id and owner_id=auth.uid() and not archived));
create policy invitations_delete on public.studio_invitations for delete to authenticated using(invited_user_id=auth.uid() or exists(select 1 from public.studio_rooms where id=room_id and owner_id=auth.uid()));
create policy generations_read on public.studio_generations for select to authenticated using(user_id=auth.uid());
create policy artworks_read on public.studio_artworks for select using(public.studio_can_read(room_id));
create policy comments_read on public.studio_comments for select using(public.studio_art_read(artwork_id));
create policy comments_insert on public.studio_comments for insert to authenticated with check(user_id=auth.uid() and public.studio_art_read(artwork_id));
create policy comments_delete on public.studio_comments for delete to authenticated using(user_id=auth.uid());
create policy messages_read on public.studio_messages for select using(public.studio_can_read(room_id));
create policy messages_insert on public.studio_messages for insert to authenticated with check(user_id=auth.uid() and public.studio_can_write(room_id));
create policy messages_delete on public.studio_messages for delete to authenticated using(user_id=auth.uid());
create policy likes_read on public.studio_likes for select using(public.studio_art_read(artwork_id));
create policy likes_insert on public.studio_likes for insert to authenticated with check(user_id=auth.uid() and public.studio_art_read(artwork_id));
create policy likes_delete on public.studio_likes for delete to authenticated using(user_id=auth.uid());
create policy ab_read on public.studio_artwork_bookmarks for select to authenticated using(user_id=auth.uid() and public.studio_art_read(artwork_id));
create policy ab_insert on public.studio_artwork_bookmarks for insert to authenticated with check(user_id=auth.uid() and public.studio_art_read(artwork_id));
create policy ab_delete on public.studio_artwork_bookmarks for delete to authenticated using(user_id=auth.uid());
create policy rb_read on public.studio_room_bookmarks for select to authenticated using(user_id=auth.uid() and public.studio_can_read(room_id));
create policy rb_insert on public.studio_room_bookmarks for insert to authenticated with check(user_id=auth.uid() and public.studio_can_read(room_id));
create policy rb_delete on public.studio_room_bookmarks for delete to authenticated using(user_id=auth.uid());
create policy follows_read on public.studio_follows for select using(true);
create policy follows_insert on public.studio_follows for insert to authenticated with check(user_id=auth.uid());
create policy follows_delete on public.studio_follows for delete to authenticated using(user_id=auth.uid());
create function public.studio_accept_invitation(p_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; begin
 delete from public.studio_invitations where id=p_id and invited_user_id=auth.uid() and expires_at>now() returning room_id into r;
 if r is null then raise exception 'Invitation unavailable'; end if;
 insert into public.studio_members(room_id,user_id) values(r,auth.uid()) on conflict do nothing;
 return r;
end $$;
-- Atomic reservation: authenticated identity, serialized per-user quota, immutable request key.
create function public.studio_reserve_generation(p_id uuid,p_room uuid,p_prompt text,p_parent uuid default null)
returns public.studio_generations language plpgsql security definer set search_path='' as $$
declare g public.studio_generations; prefix text; begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,38));
 select * into g from public.studio_generations where id=p_id;
 if found then
 if g.user_id<>auth.uid() or g.room_id<>p_room or g.prompt<>p_prompt or g.parent_id is distinct from p_parent then raise exception 'Request key conflict'; end if;
 return g;
 end if;
 if not public.studio_can_write(p_room) then raise exception 'Join an active room first'; end if;
 if p_parent is not null and not public.studio_art_read(p_parent) then raise exception 'Remix source unavailable'; end if;
 if length(trim(p_prompt)) not between 1 and 12000 then raise exception 'Invalid prompt'; end if;
 if (select count(*) from public.studio_generations where user_id=auth.uid() and created_at>now()-interval '1 hour')>=20 then raise exception 'Hourly generation limit reached'; end if;
 if exists(select 1 from public.studio_generations where user_id=auth.uid() and status='running' and created_at>now()-interval '10 minutes') then raise exception 'A generation is already running'; end if;
 select style_prompt into prefix from public.studio_rooms where id=p_room;
 insert into public.studio_generations(id,user_id,room_id,prompt,effective_prompt,parent_id) values(p_id,auth.uid(),p_room,p_prompt,concat_ws(E'\n',nullif(prefix,''),p_prompt),p_parent) returning * into g;
 return g;
end $$;
-- Server-only claim prevents duplicate provider calls for the same reservation.
alter table public.studio_generations add column claimed_at timestamptz;
create function public.studio_finish_generation(p_id uuid,p_path text) returns uuid language plpgsql security definer set search_path='' as $$
declare g public.studio_generations; a uuid; begin
 select * into strict g from public.studio_generations where id=p_id for update;
 select id into a from public.studio_artworks where generation_id=p_id;
 if a is not null then return a; end if;
 if g.status<>'running' or g.claimed_at is null then raise exception 'Request is not running'; end if;
 if p_path<>g.user_id::text||'/'||g.id::text||'.png' then raise exception 'Invalid storage path'; end if;
 insert into public.studio_artworks(generation_id,room_id,user_id,parent_id,prompt,storage_path)
 values(g.id,g.room_id,g.user_id,g.parent_id,g.prompt,p_path) returning id into a;
 update public.studio_generations set status='succeeded',completed_at=now() where id=p_id;
 return a;
end $$;
revoke all on function public.studio_finish_generation(uuid,text) from public,anon,authenticated;
grant execute on function public.studio_finish_generation(uuid,text) to service_role;
revoke all on function public.studio_reserve_generation(uuid,uuid,text,uuid),public.studio_accept_invitation(uuid) from public,anon;
grant execute on function public.studio_reserve_generation(uuid,uuid,text,uuid),public.studio_accept_invitation(uuid) to authenticated;
-- Empty public landing room; never seed fake people, activity or artwork.
insert into public.studio_rooms(slug,title,description) values('mainstream','Community stream','Join the room and create your first image.');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('studio-artworks','studio-artworks',false,20971520,array['image/png']) on conflict(id) do nothing;
create policy studio_storage_read on storage.objects for select to anon,authenticated using(bucket_id='studio-artworks' and exists(select 1 from public.studio_artworks where storage_path=name and public.studio_can_read(room_id)));
commit;
