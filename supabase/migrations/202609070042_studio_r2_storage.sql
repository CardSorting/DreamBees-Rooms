begin;
-- Object keys are unchanged. Image bytes now live at studio-artworks/<storage_path>
-- in private R2, served only after studio_artworks RLS authorizes the caller.
-- Keep the old bucket and any backups; disable its browser read policy.
drop policy if exists studio_storage_read on storage.objects;
comment on column public.studio_artworks.storage_path is 'Relative PNG key in private R2: studio-artworks/<storage_path>. Access through /api/studio/images/<artwork UUID> after RLS authorization.';
notify pgrst, 'reload schema';
commit;
