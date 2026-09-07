begin;
-- Invoker views preserve every underlying row policy, including private rooms.
-- Aggregate in PostgreSQL instead of issuing several HTTP requests per card.
create index if not exists studio_follows_target_idx on public.studio_follows(followed_id);
create index if not exists studio_likes_artwork_idx on public.studio_likes(artwork_id);
create view public.studio_profile_cards with (security_invoker=true) as
select p.*,
 (select count(*) from public.studio_follows f where f.followed_id=p.id) as followers,
 (select count(*) from public.studio_follows f where f.user_id=p.id) as following
from public.studio_profiles p;
create view public.studio_room_cards with (security_invoker=true) as
select r.*, (select count(*) from public.studio_members m where m.room_id=r.id) as member_count
from public.studio_rooms r;
create view public.studio_artwork_cards with (security_invoker=true) as
select a.*,
 (select count(*) from public.studio_likes l where l.artwork_id=a.id) as like_count,
 exists(select 1 from public.studio_likes l where l.artwork_id=a.id and l.user_id=(select auth.uid())) as liked,
 exists(select 1 from public.studio_artwork_bookmarks b where b.artwork_id=a.id and b.user_id=(select auth.uid())) as bookmarked,
 (select to_jsonb(p) from public.studio_publications p where p.artwork_id=a.id) as publication,
 (select to_jsonb(f) from public.studio_favors f where f.artwork_id=a.id) as favor,
 (select r.owner_id from public.studio_rooms r where r.id=a.room_id) as room_owner
from public.studio_artworks a;
grant select on public.studio_profile_cards, public.studio_room_cards, public.studio_artwork_cards to anon, authenticated;
notify pgrst, 'reload schema';
commit;
