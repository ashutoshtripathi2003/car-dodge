-- KPL 2027 — Foundation: types, admin RBAC, audit log, rate limiting, settings
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'auction_admin', 'registration_admin', 'content_admin');

create type public.app_permission as enum (
  'manage_admins',
  'manage_settings',
  'view_audit',
  'view_players',
  'review_players',
  'export_players',
  'manage_teams',
  'manage_pool',
  'run_auction',
  'view_auction_reports',
  'reverse_sales',
  'manage_content'
);

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- True while a trusted SECURITY DEFINER routine is mutating guarded columns.
create or replace function public.kpl_internal()
returns boolean language sql stable as $$
  select coalesce(current_setting('kpl.internal', true), '') = 'on'
$$;

create or replace function public.kpl_enter_internal()
returns void language sql as $$
  select set_config('kpl.internal', 'on', true)
$$;

create or replace function public.jwt_claims()
returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

-- ---------------------------------------------------------------------------
-- Administrators & permissions
-- ---------------------------------------------------------------------------
create table public.admin_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  role public.app_role not null,
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  last_login_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index admin_profiles_email_key on public.admin_profiles (lower(email));
create trigger admin_profiles_touch before update on public.admin_profiles
  for each row execute function public.touch_updated_at();

create table public.role_permissions (
  role public.app_role not null,
  permission public.app_permission not null,
  primary key (role, permission)
);

insert into public.role_permissions (role, permission)
select 'super_admin', p from unnest(enum_range(null::public.app_permission)) as p;

insert into public.role_permissions (role, permission) values
  ('auction_admin', 'view_players'),
  ('auction_admin', 'manage_pool'),
  ('auction_admin', 'run_auction'),
  ('auction_admin', 'view_auction_reports'),
  ('registration_admin', 'view_players'),
  ('registration_admin', 'review_players'),
  ('registration_admin', 'export_players'),
  ('content_admin', 'manage_content');

-- Platform-level security settings (Super Admin only).
create table public.platform_settings (
  id boolean primary key default true check (id),
  require_admin_mfa boolean not null default false,
  admin_idle_timeout_minutes integer not null default 30 check (admin_idle_timeout_minutes between 5 and 720),
  updated_at timestamptz not null default now()
);
insert into public.platform_settings default values;
create trigger platform_settings_touch before update on public.platform_settings
  for each row execute function public.touch_updated_at();

-- Is the current session allowed to act as an administrator at all?
-- When MFA is mandatory, the session must be at assurance level 2.
create or replace function public.admin_session_ok()
returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when (select require_admin_mfa from public.platform_settings limit 1)
      then coalesce(public.jwt_claims() ->> 'aal', 'aal1') = 'aal2'
    else true
  end
$$;

create or replace function public.has_permission(p public.app_permission)
returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (
       select 1
       from public.admin_profiles ap
       join public.role_permissions rp on rp.role = ap.role
       where ap.id = auth.uid() and ap.is_active and rp.permission = p
     )
     and public.admin_session_ok()
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from public.admin_profiles where id = auth.uid() and is_active)
     and public.admin_session_ok()
$$;

create or replace function public.require_permission(p public.app_permission)
returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_permission(p) then
    raise exception 'KPL_FORBIDDEN: missing permission %', p using errcode = '42501';
  end if;
end $$;

-- The permissions of the signed-in administrator (used by the UI).
create or replace function public.my_permissions()
returns setof public.app_permission
language sql stable security definer set search_path = public as $$
  select rp.permission
  from public.admin_profiles ap
  join public.role_permissions rp on rp.role = ap.role
  where ap.id = auth.uid() and ap.is_active
$$;

-- Keep at least one active Super Admin, and stop admins elevating themselves.
create or replace function public.admin_profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  remaining integer;
begin
  if tg_op = 'UPDATE' and new.id = auth.uid() and not public.kpl_internal() then
    if new.role is distinct from old.role or new.is_active is distinct from old.is_active then
      raise exception 'KPL_FORBIDDEN: you cannot change your own role or status' using errcode = '42501';
    end if;
  end if;

  if (tg_op = 'DELETE' and old.role = 'super_admin' and old.is_active)
     or (tg_op = 'UPDATE' and old.role = 'super_admin' and old.is_active
         and (new.role <> 'super_admin' or not new.is_active)) then
    select count(*) into remaining
    from public.admin_profiles
    where role = 'super_admin' and is_active and id <> old.id;
    if remaining = 0 then
      raise exception 'KPL_RULE: at least one active Super Admin is required';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger admin_profiles_guard before update or delete on public.admin_profiles
  for each row execute function public.admin_profiles_guard();

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_email text,
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

create or replace function public.audit_logs_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'KPL_RULE: audit log entries cannot be modified or deleted';
end $$;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

create or replace function public.log_audit(
  p_action text,
  p_entity_type text default null,
  p_entity_id text default null,
  p_details jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    (select email from public.admin_profiles where id = auth.uid()),
    p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb)
  );
end $$;

-- Server-side variant (service role only) for events without a user JWT,
-- such as sign-in attempts and public registrations.
create or replace function public.log_audit_as(
  p_actor_id uuid,
  p_action text,
  p_entity_type text default null,
  p_entity_id text default null,
  p_details jsonb default '{}'::jsonb,
  p_ip text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, details, ip)
  values (
    p_actor_id,
    (select email from public.admin_profiles where id = p_actor_id),
    p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb), p_ip
  );
end $$;

-- Generic row-change auditing for sensitive tables.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  changes jsonb := '{}'::jsonb;
  k text;
  old_j jsonb;
  new_j jsonb;
  entity text;
begin
  if tg_op = 'INSERT' then
    entity := (to_jsonb(new) ->> 'id');
    perform public.log_audit(tg_table_name || '.create', tg_table_name, entity, '{}'::jsonb);
    return new;
  elsif tg_op = 'DELETE' then
    entity := (to_jsonb(old) ->> 'id');
    perform public.log_audit(tg_table_name || '.delete', tg_table_name, entity, to_jsonb(old));
    return old;
  end if;

  old_j := to_jsonb(old);
  new_j := to_jsonb(new);
  for k in select jsonb_object_keys(new_j) loop
    if k not in ('updated_at', 'last_login_at') and (old_j -> k) is distinct from (new_j -> k) then
      changes := changes || jsonb_build_object(k, jsonb_build_object('from', old_j -> k, 'to', new_j -> k));
    end if;
  end loop;
  if changes <> '{}'::jsonb then
    perform public.log_audit(tg_table_name || '.update', tg_table_name, new_j ->> 'id', changes);
  end if;
  return new;
end $$;

create trigger admin_profiles_audit after insert or update or delete on public.admin_profiles
  for each row execute function public.audit_row_change();
create trigger platform_settings_audit after update on public.platform_settings
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window, shared across serverless instances)
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

create or replace function public.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into n;

  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return n <= p_limit;
end $$;

-- ---------------------------------------------------------------------------
-- Site settings (public tournament information)
-- ---------------------------------------------------------------------------
create table public.site_settings (
  id boolean primary key default true check (id),
  tournament_name text not null default 'Krishnadham Premier League',
  short_name text not null default 'KPL',
  season text not null default '2027',
  tournament_starts_at timestamptz not null default '2027-01-23 09:00:00+05:30',
  hero_headline text not null default 'THE GAME BEGINS HERE.',
  hero_subtext text not null default 'Krishnadham Premier League 2027 — Where passion meets competition.',
  hero_image_path text,
  logo_path text,
  venue text not null default 'Krishnadham Cricket Ground',
  city text not null default 'Krishnadham',
  contact_email text,
  contact_phone text,
  contact_address text,
  social_links jsonb not null default '{}'::jsonb,
  -- registration
  registration_open boolean not null default true,
  registration_deadline timestamptz,
  registration_prefix text not null default 'KPL27' check (registration_prefix ~ '^[A-Z0-9]{2,10}$'),
  min_age integer check (min_age is null or min_age between 5 and 80),
  max_age integer check (max_age is null or max_age between 5 and 99),
  require_gender boolean not null default false,
  require_address boolean not null default false,
  require_id_document boolean not null default false,
  -- auction visibility
  auction_date timestamptz,
  auction_venue text,
  publish_auction_results boolean not null default false,
  show_auction_prices boolean not null default true,
  -- points table
  overs_per_innings integer not null default 10 check (overs_per_innings between 1 and 50),
  points_for_win integer not null default 2,
  points_for_tie integer not null default 1,
  points_for_no_result integer not null default 1,
  updated_at timestamptz not null default now()
);
insert into public.site_settings default values;
create trigger site_settings_touch before update on public.site_settings
  for each row execute function public.touch_updated_at();
create trigger site_settings_audit after update on public.site_settings
  for each row execute function public.audit_row_change();

-- Content admins may edit presentation fields; tournament rules need manage_settings.
create or replace function public.site_settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.kpl_internal() or public.has_permission('manage_settings') then
    return new;
  end if;
  if new.registration_open is distinct from old.registration_open
     or new.registration_deadline is distinct from old.registration_deadline
     or new.registration_prefix is distinct from old.registration_prefix
     or new.min_age is distinct from old.min_age
     or new.max_age is distinct from old.max_age
     or new.require_gender is distinct from old.require_gender
     or new.require_address is distinct from old.require_address
     or new.require_id_document is distinct from old.require_id_document
     or new.publish_auction_results is distinct from old.publish_auction_results
     or new.show_auction_prices is distinct from old.show_auction_prices
     or new.overs_per_innings is distinct from old.overs_per_innings
     or new.points_for_win is distinct from old.points_for_win
     or new.points_for_tie is distinct from old.points_for_tie
     or new.points_for_no_result is distinct from old.points_for_no_result then
    raise exception 'KPL_FORBIDDEN: only a Super Admin can change registration, auction visibility or points rules'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger site_settings_guard before update on public.site_settings
  for each row execute function public.site_settings_guard();
