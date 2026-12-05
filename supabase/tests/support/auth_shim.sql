-- Test-only stand-in for the parts of Supabase that migrations rely on.
-- Never applied to a real project.
create role anon nologin;
create role authenticated nologin;
grant usage on schema public to anon, authenticated;

create schema auth;
-- email_confirmed_at defaults to now() so a fixture user is a confirmed one, as every real
-- user who can sign in is; a test that needs an unconfirmed user sets it to null (ADR-065).
create table auth.users (
  id uuid primary key,
  email text,
  phone text,
  encrypted_password text,
  email_confirmed_at timestamptz default now(),
  last_sign_in_at timestamptz,
  banned_until timestamptz,
  raw_user_meta_data jsonb,
  raw_app_meta_data jsonb,
  email_change text,
  phone_change text,
  confirmation_token text,
  recovery_token text,
  email_change_token_current text,
  email_change_token_new text,
  phone_change_token text,
  reauthentication_token text
);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  not_after timestamptz
);
create table auth.refresh_tokens (
  user_id text,
  session_id uuid references auth.sessions (id) on delete cascade
);
create table auth.one_time_tokens (user_id uuid references auth.users (id) on delete cascade);
create table auth.mfa_factors (user_id uuid references auth.users (id) on delete cascade);
create table auth.identities (user_id uuid references auth.users (id) on delete cascade, identity_data jsonb);
grant usage on schema auth to anon, authenticated;

create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function public.test_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
  perform set_config('request.jwt.claims', '{}', true);
  execute 'set local role authenticated';
end $$;

create function public.test_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);
  execute 'set local role anon';
end $$;

create function public.test_assert(ok boolean, msg text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'ASSERT FAILED: %', msg; end if;
end $$;

-- Like a hosted project, everything the migrations create in public starts out
-- granted to the client roles, so a migration that forgets its
-- `revoke all ... from public, anon, authenticated` fails here, in the schema
-- guards (ADR-024), instead of shipping open. Set last, so the helpers above
-- keep their plain defaults.
alter default privileges in schema public grant all on tables    to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
