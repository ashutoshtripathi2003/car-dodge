-- Minimal stand-in for the Supabase auth schema so the database tests can run
-- on a bare PostgreSQL server (no GoTrue needed).
create table if not exists auth.users (
  id uuid primary key,
  email text,
  aud text default 'authenticated',
  role text default 'authenticated',
  created_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;
