begin;
-- INSERT RETURNING evaluates SELECT policies before a STABLE helper can see
-- the newly inserted row. Check the new row's ownership directly.
alter policy rooms_read on public.studio_rooms
 using (visibility='public' or owner_id=auth.uid() or public.studio_can_read(id));
notify pgrst, 'reload schema';
commit;
