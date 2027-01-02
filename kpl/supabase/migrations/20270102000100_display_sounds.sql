-- Sound files the big screen plays: background music and real recordings for
-- the garage truck scene. Each value is a path in public-media under sounds/.
-- Only a Super Admin can change them (auction_settings_update policy).

create or replace function public.valid_display_sounds(p jsonb)
returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) e
      where e.key not in ('music', 'truck', 'horn', 'stamp', 'shutter_up', 'shutter_down')
        or jsonb_typeof(e.value) <> 'string'
        or (e.value #>> '{}') !~ '^(r2:)?sounds/[0-9a-f-]{36}\.(mp3|m4a|aac|ogg|wav|webm)$'
    )
$$;

alter table public.auction_settings
  add column if not exists display_sounds jsonb not null default '{}'::jsonb;
alter table public.auction_settings drop constraint if exists auction_settings_display_sounds_check;
alter table public.auction_settings add constraint auction_settings_display_sounds_check
  check (public.valid_display_sounds(display_sounds));

-- Allow audio in the website media bucket (Supabase Storage).
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct t) from unnest(coalesce(allowed_mime_types, '{}') || array[
    'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm']) t)
where id = 'public-media';
