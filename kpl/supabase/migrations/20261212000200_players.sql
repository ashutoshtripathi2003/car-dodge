-- KPL 2027 — Central player database & registration
-- ---------------------------------------------------------------------------

create type public.registration_status as enum ('submitted', 'under_review', 'approved', 'rejected', 'incomplete');
create type public.playing_role as enum ('batsman', 'bowler', 'all_rounder', 'wicketkeeper');
create type public.batting_style as enum ('right_handed', 'left_handed');
create type public.bowling_style as enum (
  'right_arm_fast', 'left_arm_fast', 'right_arm_medium', 'left_arm_medium',
  'right_arm_spin', 'left_arm_spin', 'does_not_bowl'
);
create type public.skill_level as enum ('beginner', 'intermediate', 'advanced', 'professional');
create type public.gender as enum ('male', 'female', 'other');
create type public.player_source as enum ('web', 'admin', 'import');
create type public.document_type as enum ('certificate', 'identity', 'other');

create sequence public.player_registration_seq start 1;

create table public.players (
  id uuid primary key default gen_random_uuid(),
  registration_id text not null unique,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  date_of_birth date not null check (date_of_birth > date '1930-01-01' and date_of_birth < current_date),
  gender public.gender,
  mobile text not null check (mobile ~ '^[0-9]{10,15}$'),
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  address text check (address is null or char_length(address) <= 500),
  playing_role public.playing_role not null,
  batting_style public.batting_style not null,
  bowling_style public.bowling_style not null,
  experience_years smallint check (experience_years is null or experience_years between 0 and 60),
  experience_summary text check (experience_summary is null or char_length(experience_summary) <= 2000),
  previous_tournaments text check (previous_tournaments is null or char_length(previous_tournaments) <= 2000),
  achievements text check (achievements is null or char_length(achievements) <= 2000),
  preferred_position text check (preferred_position is null or char_length(preferred_position) <= 120),
  skill_level public.skill_level not null default 'intermediate',
  photo_path text,
  action_photo_path text,
  status public.registration_status not null default 'submitted',
  status_reason text check (status_reason is null or char_length(status_reason) <= 1000),
  auction_eligible boolean not null default false,
  is_archived boolean not null default false,
  source public.player_source not null default 'web',
  submission_token uuid unique,
  consent_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_eligible_requires_approval check (not auction_eligible or (status = 'approved' and not is_archived))
);

create unique index players_mobile_key on public.players (mobile);
create unique index players_email_key on public.players (lower(email)) where email is not null;
create unique index players_name_dob_key on public.players (lower(btrim(full_name)), date_of_birth);
create index players_status_idx on public.players (status) where not is_archived;
create index players_role_idx on public.players (playing_role);
create index players_created_idx on public.players (created_at desc);
create index players_name_idx on public.players (lower(full_name));

create or replace function public.player_age(dob date)
returns integer language sql stable as $$
  select date_part('year', age(current_date, dob))::integer
$$;

-- Registration ID: <prefix>-0001, unique and permanent.
create or replace function public.players_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  prefix text;
  candidate text;
begin
  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.city := btrim(new.city);
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  if new.registration_id is null or btrim(new.registration_id) = '' then
    select registration_prefix into prefix from public.site_settings limit 1;
    loop
      candidate := coalesce(prefix, 'KPL27') || '-' || lpad(nextval('public.player_registration_seq')::text, 4, '0');
      exit when not exists (select 1 from public.players where registration_id = candidate);
    end loop;
    new.registration_id := candidate;
  else
    new.registration_id := upper(btrim(new.registration_id));
  end if;
  return new;
end $$;
create trigger players_before_insert before insert on public.players
  for each row execute function public.players_before_insert();

create or replace function public.players_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.registration_id is distinct from old.registration_id then
    raise exception 'KPL_RULE: the registration ID is permanent and cannot be changed';
  end if;
  if new.submission_token is distinct from old.submission_token or new.created_at is distinct from old.created_at then
    raise exception 'KPL_RULE: submission metadata cannot be changed';
  end if;

  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');

  if new.status is distinct from old.status then
    if exists (select 1 from public.team_members tm where tm.player_id = old.id) and new.status <> 'approved' then
      raise exception 'KPL_RULE: this player is in a team squad; release them before changing the status';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;

  -- Losing approval or being archived removes auction eligibility.
  if new.status <> 'approved' or new.is_archived then
    new.auction_eligible := false;
  end if;

  if old.auction_eligible and not new.auction_eligible
     and exists (select 1 from public.auction_lots l where l.player_id = old.id and l.status in ('queued', 'live')) then
    raise exception 'KPL_RULE: remove this player from the auction pool before revoking eligibility';
  end if;

  new.updated_at := now();
  return new;
end $$;

create table public.player_status_history (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  from_status public.registration_status,
  to_status public.registration_status not null,
  reason text,
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index player_status_history_player_idx on public.player_status_history (player_id, created_at desc);

create or replace function public.players_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.player_status_history (player_id, from_status, to_status, reason, changed_by)
    values (new.id, null, new.status, 'Registered (' || new.source || ')', auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.player_status_history (player_id, from_status, to_status, reason, changed_by)
    values (new.id, old.status, new.status, new.status_reason, auth.uid());
  end if;
  return new;
end $$;

create trigger players_after_change after insert or update on public.players
  for each row execute function public.players_after_change();
create trigger players_audit after insert or update on public.players
  for each row execute function public.audit_row_change();

create table public.player_documents (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  doc_type public.document_type not null,
  file_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index player_documents_player_idx on public.player_documents (player_id);

create table public.player_notes (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete set null,
  note text not null check (char_length(btrim(note)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index player_notes_player_idx on public.player_notes (player_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Public registration (called by the server with the service role only, after
-- validation, rate limiting and upload verification).
-- ---------------------------------------------------------------------------
create or replace function public.submit_registration(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.site_settings;
  existing public.players;
  new_player public.players;
  doc jsonb;
  dob date := (p ->> 'date_of_birth')::date;
  age_years integer;
  v_mobile text := p ->> 'mobile';
  v_email text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_token uuid := (p ->> 'submission_token')::uuid;
begin
  select * into s from public.site_settings limit 1;

  -- Idempotent retry of the same submission.
  select * into existing from public.players where submission_token = v_token;
  if found then
    return jsonb_build_object('player_id', existing.id, 'registration_id', existing.registration_id,
                              'created_at', existing.created_at, 'duplicate_submission', true);
  end if;

  if not s.registration_open then
    raise exception 'KPL_REGISTRATION_CLOSED';
  end if;
  if s.registration_deadline is not null and now() > s.registration_deadline then
    raise exception 'KPL_REGISTRATION_CLOSED';
  end if;

  age_years := public.player_age(dob);
  if s.min_age is not null and age_years < s.min_age then
    raise exception 'KPL_AGE_OUT_OF_RANGE';
  end if;
  if s.max_age is not null and age_years > s.max_age then
    raise exception 'KPL_AGE_OUT_OF_RANGE';
  end if;
  if s.require_gender and coalesce(p ->> 'gender', '') = '' then
    raise exception 'KPL_VALIDATION: gender is required';
  end if;
  if s.require_address and coalesce(btrim(p ->> 'address'), '') = '' then
    raise exception 'KPL_VALIDATION: address is required';
  end if;
  if s.require_id_document and not exists (
       select 1 from jsonb_array_elements(coalesce(p -> 'documents', '[]'::jsonb)) d where d ->> 'doc_type' = 'identity') then
    raise exception 'KPL_VALIDATION: an identity document is required';
  end if;

  if exists (select 1 from public.players where mobile = v_mobile) then
    raise exception 'KPL_DUPLICATE_MOBILE';
  end if;
  if v_email is not null and exists (select 1 from public.players where lower(email) = v_email) then
    raise exception 'KPL_DUPLICATE_EMAIL';
  end if;
  if exists (select 1 from public.players
             where lower(full_name) = lower(btrim(regexp_replace(p ->> 'full_name', '\s+', ' ', 'g')))
               and date_of_birth = dob) then
    raise exception 'KPL_DUPLICATE_PLAYER';
  end if;

  insert into public.players (
    full_name, date_of_birth, gender, mobile, whatsapp, email, city, address,
    playing_role, batting_style, bowling_style, experience_years, experience_summary,
    previous_tournaments, achievements, preferred_position, skill_level,
    photo_path, action_photo_path, status, source, submission_token, consent_at
  ) values (
    p ->> 'full_name', dob, nullif(p ->> 'gender', '')::public.gender, v_mobile,
    nullif(p ->> 'whatsapp', ''), v_email, p ->> 'city', nullif(btrim(coalesce(p ->> 'address', '')), ''),
    (p ->> 'playing_role')::public.playing_role, (p ->> 'batting_style')::public.batting_style,
    (p ->> 'bowling_style')::public.bowling_style, nullif(p ->> 'experience_years', '')::smallint,
    nullif(p ->> 'experience_summary', ''), nullif(p ->> 'previous_tournaments', ''),
    nullif(p ->> 'achievements', ''), nullif(p ->> 'preferred_position', ''),
    coalesce(nullif(p ->> 'skill_level', ''), 'intermediate')::public.skill_level,
    p ->> 'photo_path', nullif(p ->> 'action_photo_path', ''), 'submitted', 'web', v_token, now()
  ) returning * into new_player;

  for doc in select * from jsonb_array_elements(coalesce(p -> 'documents', '[]'::jsonb)) loop
    insert into public.player_documents (player_id, doc_type, file_path, file_name, mime_type, size_bytes)
    values (new_player.id, (doc ->> 'doc_type')::public.document_type, doc ->> 'file_path',
            left(doc ->> 'file_name', 200), doc ->> 'mime_type', (doc ->> 'size_bytes')::integer);
  end loop;

  return jsonb_build_object('player_id', new_player.id, 'registration_id', new_player.registration_id,
                            'created_at', new_player.created_at, 'duplicate_submission', false);
exception
  when unique_violation then
    -- Two simultaneous submissions raced past the checks above.
    if sqlerrm like '%mobile%' then raise exception 'KPL_DUPLICATE_MOBILE';
    elsif sqlerrm like '%email%' then raise exception 'KPL_DUPLICATE_EMAIL';
    elsif sqlerrm like '%submission_token%' then raise exception 'KPL_DUPLICATE_SUBMISSION';
    else raise exception 'KPL_DUPLICATE_PLAYER';
    end if;
end $$;

-- Status lookup: requires registration ID + mobile + date of birth and
-- reveals only what the applicant needs.
create or replace function public.check_registration_status(p_registration_id text, p_mobile text, p_dob date)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'registration_id', registration_id,
    'full_name', full_name,
    'playing_role', playing_role,
    'status', status,
    'status_reason', case when status in ('rejected', 'incomplete') then status_reason end,
    'submitted_at', created_at,
    'reviewed_at', reviewed_at,
    'auction_eligible', auction_eligible
  )
  from public.players
  where registration_id = upper(btrim(p_registration_id))
    and mobile = p_mobile
    and date_of_birth = p_dob
    and not is_archived
$$;

-- Bulk eligibility / status updates from the admin player table.
create or replace function public.set_players_status(
  p_player_ids uuid[],
  p_status public.registration_status,
  p_reason text default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  perform public.require_permission('review_players');
  update public.players
     set status = p_status,
         status_reason = coalesce(p_reason, status_reason)
   where id = any (p_player_ids) and status is distinct from p_status;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.set_players_eligibility(p_player_ids uuid[], p_eligible boolean)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  bad integer;
begin
  perform public.require_permission('review_players');
  if p_eligible then
    select count(*) into bad from public.players
     where id = any (p_player_ids) and (status <> 'approved' or is_archived);
    if bad > 0 then
      raise exception 'KPL_RULE: only approved, active players can be made auction-eligible (% selected player(s) are not)', bad;
    end if;
  end if;
  update public.players set auction_eligible = p_eligible
   where id = any (p_player_ids) and auction_eligible is distinct from p_eligible;
  get diagnostics n = row_count;
  return n;
end $$;

-- Admin import from Excel / CSV. Rows are already validated & mapped by the
-- server; the database is the final judge of duplicates.
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  total_rows integer not null,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.import_players(
  p_file_name text,
  p_rows jsonb,
  p_status public.registration_status default 'approved',
  p_mark_eligible boolean default false,
  p_update_existing boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  idx integer := 0;
  created integer := 0;
  updated integer := 0;
  skipped integer := 0;
  errs jsonb := '[]'::jsonb;
  match public.players;
  v_reg text;
  v_email text;
  batch_id uuid;
  ids uuid[] := '{}';
  new_id uuid;
begin
  perform public.require_permission('review_players');
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'KPL_VALIDATION: rows must be an array';
  end if;
  if jsonb_array_length(p_rows) > 2000 then
    raise exception 'KPL_VALIDATION: import at most 2000 rows at a time';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    idx := idx + 1;
    v_reg := nullif(upper(btrim(coalesce(r ->> 'registration_id', ''))), '');
    v_email := nullif(lower(btrim(coalesce(r ->> 'email', ''))), '');
    match := null;

    if v_reg is not null then
      select * into match from public.players where registration_id = v_reg;
    end if;
    if match.id is null then
      select * into match from public.players
       where mobile = r ->> 'mobile'
          or (v_email is not null and lower(email) = v_email)
          or (lower(full_name) = lower(btrim(r ->> 'full_name')) and date_of_birth = (r ->> 'date_of_birth')::date)
       limit 1;
      if match.id is not null and v_reg is not null and match.registration_id <> v_reg then
        skipped := skipped + 1;
        errs := errs || jsonb_build_object('row', idx, 'error',
          'Matches existing player ' || match.registration_id || ' but the file says ' || v_reg);
        continue;
      end if;
    end if;

    begin
      if match.id is not null then
        if not p_update_existing then
          skipped := skipped + 1;
          errs := errs || jsonb_build_object('row', idx, 'error', 'Already registered as ' || match.registration_id || ' (skipped)');
          ids := ids || match.id;
          continue;
        end if;
        update public.players set
          full_name = coalesce(nullif(r ->> 'full_name', ''), full_name),
          date_of_birth = coalesce((r ->> 'date_of_birth')::date, date_of_birth),
          mobile = coalesce(nullif(r ->> 'mobile', ''), mobile),
          whatsapp = coalesce(nullif(r ->> 'whatsapp', ''), whatsapp),
          email = coalesce(v_email, email),
          city = coalesce(nullif(r ->> 'city', ''), city),
          playing_role = coalesce(nullif(r ->> 'playing_role', '')::public.playing_role, playing_role),
          batting_style = coalesce(nullif(r ->> 'batting_style', '')::public.batting_style, batting_style),
          bowling_style = coalesce(nullif(r ->> 'bowling_style', '')::public.bowling_style, bowling_style),
          experience_years = coalesce(nullif(r ->> 'experience_years', '')::smallint, experience_years),
          experience_summary = coalesce(nullif(r ->> 'experience_summary', ''), experience_summary),
          skill_level = coalesce(nullif(r ->> 'skill_level', '')::public.skill_level, skill_level)
        where id = match.id;
        updated := updated + 1;
        ids := ids || match.id;
      else
        insert into public.players (
          registration_id, full_name, date_of_birth, mobile, whatsapp, email, city,
          playing_role, batting_style, bowling_style, experience_years, experience_summary,
          skill_level, status, source
        ) values (
          v_reg, r ->> 'full_name', (r ->> 'date_of_birth')::date, r ->> 'mobile',
          nullif(r ->> 'whatsapp', ''), v_email, coalesce(nullif(r ->> 'city', ''), 'Not provided'),
          (r ->> 'playing_role')::public.playing_role,
          coalesce(nullif(r ->> 'batting_style', ''), 'right_handed')::public.batting_style,
          coalesce(nullif(r ->> 'bowling_style', ''), 'does_not_bowl')::public.bowling_style,
          nullif(r ->> 'experience_years', '')::smallint, nullif(r ->> 'experience_summary', ''),
          coalesce(nullif(r ->> 'skill_level', ''), 'intermediate')::public.skill_level,
          p_status, 'import'
        ) returning id into new_id;
        created := created + 1;
        ids := ids || new_id;
      end if;
    exception when others then
      skipped := skipped + 1;
      errs := errs || jsonb_build_object('row', idx, 'error', sqlerrm);
    end;
  end loop;

  if p_mark_eligible then
    update public.players set auction_eligible = true
     where id = any (ids) and status = 'approved' and not is_archived;
  end if;

  insert into public.import_batches (file_name, total_rows, created_count, updated_count, skipped_count, errors)
  values (left(p_file_name, 200), idx, created, updated, skipped, errs)
  returning id into batch_id;

  perform public.log_audit('players.import', 'import_batches', batch_id::text,
    jsonb_build_object('file', p_file_name, 'created', created, 'updated', updated, 'skipped', skipped));

  return jsonb_build_object('batch_id', batch_id, 'total', idx, 'created', created, 'updated', updated,
                            'skipped', skipped, 'errors', errs, 'player_ids', to_jsonb(ids));
end $$;

create trigger players_before_update before update on public.players
  for each row execute function public.players_before_update();
