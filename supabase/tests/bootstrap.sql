-- Minimal auth contract for a NEW disposable PostgreSQL cluster only.
-- This does not emulate GoTrue, PostgREST, JWT verification, or hosted defaults.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
create table auth.users (id uuid primary key, email_confirmed_at timestamptz, phone_confirmed_at timestamptz, is_anonymous boolean default false);
create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  provider text not null,
  provider_id text not null,
  identity_data jsonb,
  unique(provider_id,provider)
);
revoke all on auth.identities from public,anon,authenticated,service_role;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Storage-only fixtures: canonical one-signature envelopes with synthetic
-- message bytes. Real Ed25519/intent verification lives in the JS tests.
-- This schema exists ONLY in the disposable test cluster, never migrations.
create schema test_support;
grant usage on schema test_support to anon,authenticated,service_role;
create function test_support.wire(p_signature text) returns text language sql immutable as $$
  select case p_signature
    when repeat('5',88) then 'AcuT9RPNV7cWxPNesIcEkUz/eIFkbgztwdtN3ub6c/hg2QEBgMxaZPSta3OngkGuK0hofycUR9wR9wR9wR9wR9wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
    when repeat('6',88) then 'Af548ljAraTcdjA2XKjFtaA/VqG9iZApMlIhVqC5EPZ5D0FB4P9w/jHYxlCRYtIZthqCnvDZWdMWdMWdMWdMWdMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
  end;
$$;

-- Supabase Storage contract for studio policies (disposable cluster only).
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated,service_role;
grant select on storage.objects to anon,authenticated;
grant all on storage.objects,storage.buckets to service_role;
