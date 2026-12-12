-- KPL 2027 — Tournament (fixtures, results, points) and website content
-- ---------------------------------------------------------------------------

create type public.fixture_status as enum ('scheduled', 'live', 'completed', 'abandoned', 'postponed');
create type public.result_type as enum ('normal', 'tie', 'no_result');
create type public.announcement_category as enum ('general', 'registration', 'auction', 'match_day', 'notice');
create type public.sponsor_tier as enum ('title', 'powered_by', 'associate', 'partner');
create type public.media_kind as enum ('image', 'video');

-- ---------------------------------------------------------------------------
-- Fixtures & results
-- ---------------------------------------------------------------------------
create table public.fixtures (
  id uuid primary key default gen_random_uuid(),
  match_number integer not null unique check (match_number > 0),
  stage text not null default 'League' check (char_length(stage) between 1 and 40),
  team_a_id uuid references public.teams (id) on delete restrict,
  team_b_id uuid references public.teams (id) on delete restrict,
  team_a_label text,
  team_b_label text,
  starts_at timestamptz not null,
  venue text not null,
  status public.fixture_status not null default 'scheduled',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (team_a_id is null or team_b_id is null or team_a_id <> team_b_id)
);
create index fixtures_starts_idx on public.fixtures (starts_at);
create trigger fixtures_touch before update on public.fixtures
  for each row execute function public.touch_updated_at();
create trigger fixtures_audit after insert or update or delete on public.fixtures
  for each row execute function public.audit_row_change();

create or replace function public.valid_overs(o numeric)
returns boolean language sql immutable as $$
  select o is null or (o >= 0 and (o - trunc(o)) * 10 < 6 and (o * 10) = trunc(o * 10))
$$;

create or replace function public.overs_to_balls(o numeric)
returns integer language sql immutable as $$
  select (trunc(o) * 6 + round((o - trunc(o)) * 10))::integer
$$;

create table public.match_results (
  fixture_id uuid primary key references public.fixtures (id) on delete cascade,
  result_type public.result_type not null default 'normal',
  winner_team_id uuid references public.teams (id) on delete restrict,
  team_a_runs integer check (team_a_runs is null or team_a_runs >= 0),
  team_a_wickets integer check (team_a_wickets is null or team_a_wickets between 0 and 10),
  team_a_overs numeric(4, 1) check (public.valid_overs(team_a_overs)),
  team_b_runs integer check (team_b_runs is null or team_b_runs >= 0),
  team_b_wickets integer check (team_b_wickets is null or team_b_wickets between 0 and 10),
  team_b_overs numeric(4, 1) check (public.valid_overs(team_b_overs)),
  summary text check (summary is null or char_length(summary) <= 500),
  player_of_match_id uuid references public.players (id) on delete set null,
  player_of_match_name text,
  highlights text check (highlights is null or char_length(highlights) <= 5000),
  highlights_url text check (highlights_url is null or highlights_url ~* '^https?://'),
  updated_at timestamptz not null default now(),
  check (result_type <> 'normal' or winner_team_id is not null),
  check (result_type = 'normal' or winner_team_id is null)
);
create trigger match_results_touch before update on public.match_results
  for each row execute function public.touch_updated_at();
create trigger match_results_audit after insert or update or delete on public.match_results
  for each row execute function public.audit_row_change();

create or replace function public.match_results_validate()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  f public.fixtures;
begin
  select * into f from public.fixtures where id = new.fixture_id;
  if new.winner_team_id is not null and new.winner_team_id not in (f.team_a_id, f.team_b_id) then
    raise exception 'KPL_VALIDATION: the winner must be one of the two teams';
  end if;
  if new.player_of_match_id is not null and new.player_of_match_name is null then
    select full_name into new.player_of_match_name from public.players where id = new.player_of_match_id;
  end if;
  return new;
end $$;
create trigger match_results_validate before insert or update on public.match_results
  for each row execute function public.match_results_validate();

-- ---------------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category public.announcement_category not null default 'general',
  excerpt text check (excerpt is null or char_length(excerpt) <= 400),
  body text not null default '',
  cover_path text,
  is_pinned boolean not null default false,
  is_published boolean not null default false,
  published_at timestamptz,
  author_id uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_published_idx on public.announcements (is_published, published_at desc);
create trigger announcements_touch before update on public.announcements
  for each row execute function public.touch_updated_at();
create trigger announcements_audit after insert or update or delete on public.announcements
  for each row execute function public.audit_row_change();

create or replace function public.announcements_publish_stamp()
returns trigger language plpgsql as $$
begin
  if new.is_published and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger announcements_publish_stamp before insert or update on public.announcements
  for each row execute function public.announcements_publish_stamp();

create table public.site_pages (
  key text primary key check (key ~ '^[a-z_]+$'),
  title text not null,
  subtitle text,
  body text not null default '',
  sort_order integer not null default 0,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger site_pages_touch before update on public.site_pages
  for each row execute function public.touch_updated_at();
create trigger site_pages_audit after update on public.site_pages
  for each row execute function public.audit_row_change();

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(btrim(question)) between 3 and 300),
  answer text not null check (char_length(btrim(answer)) between 1 and 3000),
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  tier public.sponsor_tier not null default 'partner',
  logo_path text,
  website_url text check (website_url is null or website_url ~* '^https?://'),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.gallery_albums (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category text not null default 'Matches' check (char_length(category) between 2 and 40),
  description text,
  cover_path text,
  event_date date,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.gallery_albums (id) on delete cascade,
  kind public.media_kind not null default 'image',
  file_path text,
  video_url text check (video_url is null or video_url ~* '^https?://'),
  caption text check (caption is null or char_length(caption) <= 300),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (file_path is not null or video_url is not null)
);
create index gallery_items_album_idx on public.gallery_items (album_id, sort_order);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text,
  subject text not null check (char_length(btrim(subject)) between 2 and 160),
  message text not null check (char_length(btrim(message)) between 5 and 4000),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index contact_messages_created_idx on public.contact_messages (created_at desc);

-- ---------------------------------------------------------------------------
-- Default editable page content (real copy, editable in Admin → Content)
-- ---------------------------------------------------------------------------
insert into public.site_pages (key, title, subtitle, sort_order, body) values
('about', 'About KPL', 'The Krishnadham Premier League', 1,
$$The Krishnadham Premier League (KPL) brings the community's best cricketers together for a franchise-style tournament played with professional standards — open registration, transparent verification, a live player auction and a full league season.

KPL 2027 begins on 23 January 2027. Every player registers through this official platform, is verified by the organising committee and, once approved, enters the player pool for the live auction where franchise teams build their squads.

## Our values
- **Fair play** — every player is verified and every auction decision is recorded.
- **Opportunity** — open registration for every eligible cricketer in the community.
- **Spectacle** — a tournament experience that matches the passion of our players and supporters.$$),
('format', 'Tournament Format', 'How KPL 2027 is played', 2,
$$## League stage
All franchise teams play a round-robin league. Two points are awarded for a win, one point for a tie or no result. Teams on equal points are separated by net run rate.

## Playoffs
The top teams in the points table progress to the playoffs, culminating in the KPL 2027 Final.

## Match format
Limited-overs matches. The number of overs per innings is announced by the organising committee before the season and shown on every fixture.$$),
('rules', 'Rules & Regulations', 'Playing conditions and code of conduct', 3,
$$## Playing conditions
- Matches are played under the playing conditions announced by the organising committee.
- The umpires' decisions are final.
- Teams must report at the venue at least 30 minutes before the scheduled start.

## Squads
- Squads are formed through the official KPL 2027 player auction.
- A player may represent only one team during the season.
- Squad size limits and purse rules are published before the auction.

## Code of conduct
- Respect for umpires, opponents, officials and spectators is mandatory.
- Misconduct may lead to suspension or disqualification at the committee's discretion.$$),
('eligibility', 'Eligibility Criteria', 'Who can register for KPL 2027', 4,
$$- Players must complete the official online registration before the deadline.
- Players must provide accurate personal and cricket information; false information leads to disqualification.
- A recent photograph is mandatory.
- Age limits and any additional criteria are set by the organising committee and validated during registration.
- Only players approved by the organising committee enter the auction pool.$$),
('important_dates', 'Important Dates', 'The road to KPL 2027', 5,
$$- **Registrations open** — now, through this website.
- **Verification** — the committee reviews every application; check your status anytime with your Registration ID.
- **Player auction** — date and venue announced in News & Updates.
- **Opening match** — 23 January 2027.$$),
('team_info', 'Teams', 'The franchises of KPL 2027', 6,
$$KPL 2027 franchises build their squads in the live player auction. Each team receives an equal purse and must assemble a balanced squad within the squad-size limits.$$),
('auction_info', 'The Player Auction', 'How squads are built', 7,
$$## How the auction works
1. Approved, auction-eligible players are placed in the auction pool by category, each with a base price.
2. Players are presented one at a time. Franchises bid in fixed increments.
3. The highest bid when bidding closes wins the player. Players without bids are marked unsold and may return later in the auction.
4. Every bid is recorded live; teams can never spend beyond their purse.

## For players
Make sure your registration is approved and your profile photograph is clear — it is shown on the big screen during the auction.$$),
('contact', 'Contact', 'Reach the KPL organising committee', 8,
$$For registration, sponsorship or general enquiries, contact the KPL organising committee using the details below or send us a message.$$);

insert into public.faqs (question, answer, sort_order) values
('Who can register for KPL 2027?', 'Any cricketer who meets the eligibility criteria published on the Eligibility page can register online through this website.', 1),
('Is there a Google Form?', 'No. Registration happens only on this official website. Your information goes directly into the secure KPL player database.', 2),
('How do I know my registration was received?', 'After submitting you receive a Registration ID (for example KPL27-0001) and can download an acknowledgement. Use the Registration Status page with your ID, mobile number and date of birth to track it.', 3),
('When will I be selected for the auction?', 'The organising committee reviews every registration. Approved players are marked auction-eligible and placed in the auction pool.', 4),
('Can I edit my registration after submitting?', 'Contact the organising committee with your Registration ID. Changes are made by an administrator after verification.', 5),
('Is my personal information public?', 'No. Contact details and documents are private and visible only to authorised administrators. Only your name, playing role and photograph appear publicly once you join a team.', 6);
