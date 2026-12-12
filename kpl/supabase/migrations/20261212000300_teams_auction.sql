-- KPL 2027 — Teams, auction configuration and the live auction engine
-- ---------------------------------------------------------------------------

create type public.auction_status as enum ('scheduled', 'live', 'paused', 'completed');
create type public.lot_status as enum ('queued', 'live', 'sold', 'unsold', 'withdrawn');
create type public.acquisition_type as enum ('auction', 'direct', 'retained');

-- ---------------------------------------------------------------------------
-- Auction settings (singleton, Super Admin)
-- ---------------------------------------------------------------------------
create table public.auction_settings (
  id boolean primary key default true check (id),
  currency_symbol text not null default '₹' check (char_length(currency_symbol) between 1 and 5),
  default_purse bigint not null default 1000000 check (default_purse >= 0),
  min_squad_size integer not null default 11 check (min_squad_size >= 0),
  max_squad_size integer not null default 15 check (max_squad_size >= 1),
  default_base_price bigint not null default 10000 check (default_base_price >= 0),
  -- Ordered list of {"from": amount, "increment": step}; the step for a bid
  -- is taken from the highest "from" that is <= the current bid.
  bid_increment_rules jsonb not null default
    '[{"from":0,"increment":5000},{"from":50000,"increment":10000},{"from":200000,"increment":25000}]'::jsonb,
  lot_timer_seconds integer not null default 45 check (lot_timer_seconds between 0 and 3600),
  bid_timer_seconds integer not null default 20 check (bid_timer_seconds between 0 and 3600),
  block_bids_after_timer boolean not null default true,
  allow_jump_bids boolean not null default true,
  reserve_per_open_slot bigint not null default 0 check (reserve_per_open_slot >= 0),
  updated_at timestamptz not null default now(),
  check (max_squad_size >= min_squad_size),
  check (jsonb_typeof(bid_increment_rules) = 'array' and jsonb_array_length(bid_increment_rules) > 0)
);
insert into public.auction_settings default values;
create trigger auction_settings_touch before update on public.auction_settings
  for each row execute function public.touch_updated_at();
create trigger auction_settings_audit after update on public.auction_settings
  for each row execute function public.audit_row_change();

create or replace function public.validate_increment_rules()
returns trigger language plpgsql as $$
declare
  rule jsonb;
begin
  for rule in select * from jsonb_array_elements(new.bid_increment_rules) loop
    if (rule ->> 'from') is null or (rule ->> 'increment') is null
       or (rule ->> 'from')::bigint < 0 or (rule ->> 'increment')::bigint <= 0 then
      raise exception 'KPL_VALIDATION: every increment rule needs from >= 0 and increment > 0';
    end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(new.bid_increment_rules) x where (x ->> 'from')::bigint = 0) then
    raise exception 'KPL_VALIDATION: increment rules must include a rule starting from 0';
  end if;
  return new;
end $$;
create trigger auction_settings_validate before insert or update on public.auction_settings
  for each row execute function public.validate_increment_rules();

create or replace function public.bid_increment(p_amount bigint)
returns bigint language sql stable security definer set search_path = public as $$
  select (r ->> 'increment')::bigint
  from public.auction_settings s, jsonb_array_elements(s.bid_increment_rules) r
  where (r ->> 'from')::bigint <= coalesce(p_amount, 0)
  order by (r ->> 'from')::bigint desc
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  short_name text not null check (short_name ~ '^[A-Z0-9]{2,5}$'),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  logo_path text,
  primary_color text not null default '#F59E0B' check (primary_color ~* '^#[0-9a-f]{6}$'),
  secondary_color text not null default '#0B1530' check (secondary_color ~* '^#[0-9a-f]{6}$'),
  owner_name text check (owner_name is null or char_length(owner_name) <= 120),
  representative_name text check (representative_name is null or char_length(representative_name) <= 120),
  description text check (description is null or char_length(description) <= 2000),
  initial_purse bigint not null check (initial_purse >= 0),
  purse_spent bigint not null default 0,
  players_bought integer not null default 0 check (players_bought >= 0),
  max_squad_size integer check (max_squad_size is null or max_squad_size >= 1),
  captain_player_id uuid references public.players (id) on delete set null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teams_purse_within_budget check (purse_spent >= 0 and purse_spent <= initial_purse)
);
create unique index teams_name_key on public.teams (lower(name));
create unique index teams_short_name_key on public.teams (short_name);
create unique index teams_slug_key on public.teams (slug);
create trigger teams_audit after insert or update or delete on public.teams
  for each row execute function public.audit_row_change();

-- Private owner / representative contact details (never public).
create table public.team_contacts (
  team_id uuid primary key references public.teams (id) on delete cascade,
  owner_phone text,
  owner_email text,
  representative_phone text,
  representative_email text,
  notes text,
  updated_at timestamptz not null default now()
);
create trigger team_contacts_touch before update on public.team_contacts
  for each row execute function public.touch_updated_at();

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete restrict,
  player_id uuid not null unique references public.players (id) on delete restrict,
  acquisition public.acquisition_type not null,
  price bigint not null default 0 check (price >= 0),
  lot_id uuid,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index team_members_team_idx on public.team_members (team_id);

-- Purse and squad counters may only be changed by the auction/team routines.
create or replace function public.teams_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.kpl_internal() then
    if new.purse_spent is distinct from old.purse_spent or new.players_bought is distinct from old.players_bought then
      raise exception 'KPL_FORBIDDEN: purse and squad counters are maintained by the auction engine' using errcode = '42501';
    end if;
  end if;
  if new.initial_purse < new.purse_spent then
    raise exception 'KPL_RULE: the purse cannot be lower than the amount already spent (%)', new.purse_spent;
  end if;
  if new.captain_player_id is not null and new.captain_player_id is distinct from old.captain_player_id
     and not exists (select 1 from public.team_members where team_id = new.id and player_id = new.captain_player_id) then
    raise exception 'KPL_RULE: the captain must be a member of the squad';
  end if;
  if new.max_squad_size is not null and new.max_squad_size < new.players_bought then
    raise exception 'KPL_RULE: squad limit cannot be below the current squad size (%)', new.players_bought;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger teams_guard before update on public.teams
  for each row execute function public.teams_guard();

create or replace function public.teams_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.kpl_internal() then
    new.purse_spent := 0;
    new.players_bought := 0;
  end if;
  new.captain_player_id := null;
  return new;
end $$;
create trigger teams_before_insert before insert on public.teams
  for each row execute function public.teams_before_insert();

-- ---------------------------------------------------------------------------
-- Player categories & auctions
-- ---------------------------------------------------------------------------
create table public.player_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  description text,
  base_price bigint not null check (base_price >= 0),
  max_per_team integer check (max_per_team is null or max_per_team >= 0),
  color text not null default '#F59E0B' check (color ~* '^#[0-9a-f]{6}$'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index player_categories_name_key on public.player_categories (lower(name));
create trigger player_categories_audit after insert or update or delete on public.player_categories
  for each row execute function public.audit_row_change();

create table public.auctions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  status public.auction_status not null default 'scheduled',
  scheduled_at timestamptz,
  current_lot_id uuid,
  timer_ends_at timestamptz,
  paused_remaining_ms integer,
  started_at timestamptz,
  ended_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Only one auction can be running (live or paused) at a time.
create unique index auctions_single_running on public.auctions ((true)) where status in ('live', 'paused');

create table public.auction_lots (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auctions (id) on delete restrict,
  player_id uuid not null references public.players (id) on delete restrict,
  category_id uuid references public.player_categories (id) on delete set null,
  base_price bigint not null check (base_price >= 0),
  sequence integer not null,
  status public.lot_status not null default 'queued',
  round integer not null default 1 check (round >= 1),
  current_bid bigint,
  current_team_id uuid references public.teams (id) on delete restrict,
  bid_count integer not null default 0 check (bid_count >= 0),
  sold_price bigint,
  sold_team_id uuid references public.teams (id) on delete restrict,
  sold_at timestamptz,
  opened_at timestamptz,
  closed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (auction_id, player_id),
  constraint lots_sold_consistency check (
    (status = 'sold' and sold_price is not null and sold_team_id is not null)
    or (status <> 'sold' and sold_price is null and sold_team_id is null)
  )
);
create unique index auction_lots_sold_once on public.auction_lots (player_id) where status = 'sold';
create unique index auction_lots_single_live on public.auction_lots (auction_id) where status = 'live';
create index auction_lots_sequence_idx on public.auction_lots (auction_id, sequence);
create index auction_lots_status_idx on public.auction_lots (auction_id, status);

alter table public.auctions
  add constraint auctions_current_lot_fk foreign key (current_lot_id) references public.auction_lots (id) on delete set null;
alter table public.team_members
  add constraint team_members_lot_fk foreign key (lot_id) references public.auction_lots (id) on delete set null;

create table public.bids (
  id bigint generated always as identity primary key,
  auction_id uuid not null references public.auctions (id) on delete restrict,
  lot_id uuid not null references public.auction_lots (id) on delete restrict,
  round integer not null,
  team_id uuid not null references public.teams (id) on delete restrict,
  amount bigint not null check (amount >= 0),
  placed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  is_cancelled boolean not null default false,
  cancelled_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  cancel_reason text
);
create unique index bids_unique_active_amount on public.bids (lot_id, round, amount) where not is_cancelled;
create index bids_lot_idx on public.bids (lot_id, round, id desc);
create index bids_team_idx on public.bids (team_id);

create table public.auction_events (
  id bigint generated always as identity primary key,
  auction_id uuid not null references public.auctions (id) on delete cascade,
  lot_id uuid references public.auction_lots (id) on delete set null,
  event_type text not null,
  message text not null,
  data jsonb not null default '{}'::jsonb,
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index auction_events_auction_idx on public.auction_events (auction_id, id desc);

-- Guard: outside the engine, lots may only be re-configured while queued,
-- and auctions may only be renamed / rescheduled.
create or replace function public.auction_lots_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.kpl_internal() then
    new.updated_at := now();
    return new;
  end if;
  if old.status not in ('queued', 'unsold') then
    raise exception 'KPL_RULE: only queued or unsold lots can be edited';
  end if;
  if (to_jsonb(new) - array['category_id', 'base_price', 'sequence', 'notes', 'updated_at'])
     is distinct from (to_jsonb(old) - array['category_id', 'base_price', 'sequence', 'notes', 'updated_at']) then
    raise exception 'KPL_FORBIDDEN: lot status and bids are controlled by the auction engine' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger auction_lots_guard before update on public.auction_lots
  for each row execute function public.auction_lots_guard();

create or replace function public.auctions_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.kpl_internal() then
    if (to_jsonb(new) - array['name', 'scheduled_at', 'updated_at'])
       is distinct from (to_jsonb(old) - array['name', 'scheduled_at', 'updated_at']) then
      raise exception 'KPL_FORBIDDEN: auction state is controlled by the auction engine' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger auctions_guard before update on public.auctions
  for each row execute function public.auctions_guard();

create or replace function public.auctions_before_insert()
returns trigger language plpgsql as $$
begin
  if not public.kpl_internal() then
    new.status := 'scheduled';
    new.current_lot_id := null;
    new.timer_ends_at := null;
    new.started_at := null;
    new.ended_at := null;
  end if;
  return new;
end $$;
create trigger auctions_before_insert before insert on public.auctions
  for each row execute function public.auctions_before_insert();

create trigger auctions_audit after insert or update on public.auctions
  for each row when (not public.kpl_internal())
  execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Engine helpers
-- ---------------------------------------------------------------------------
create or replace function public.auction_event(
  p_auction uuid, p_lot uuid, p_type text, p_message text, p_data jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = public as $$
  insert into public.auction_events (auction_id, lot_id, event_type, message, data, actor_id)
  values (p_auction, p_lot, p_type, p_message, coalesce(p_data, '{}'::jsonb), auth.uid());
$$;

create or replace function public.fmt_amount(p bigint)
returns text language sql stable security definer set search_path = public as $$
  select (select currency_symbol from public.auction_settings limit 1) || to_char(p, 'FM999,999,999,999')
$$;

create or replace function public.team_squad_limit(p_team public.teams)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(p_team.max_squad_size, (select max_squad_size from public.auction_settings limit 1))
$$;

-- Largest amount the team may bid right now (purse minus reserve for the
-- minimum squad slots that would still be open after this purchase).
create or replace function public.team_max_bid(p_team public.teams)
returns bigint language sql stable security definer set search_path = public as $$
  select greatest(0,
    (p_team.initial_purse - p_team.purse_spent)
    - greatest(0, s.min_squad_size - (p_team.players_bought + 1)) * s.reserve_per_open_slot)
  from public.auction_settings s
$$;

create or replace function public.lot_min_next_bid(p_lot public.auction_lots)
returns bigint language sql stable security definer set search_path = public as $$
  select case
    when p_lot.current_bid is null then p_lot.base_price
    else p_lot.current_bid + public.bid_increment(p_lot.current_bid)
  end
$$;

-- Lock the auction row and make sure it is running.
create or replace function public.lock_running_auction(p_auction uuid, p_allow_paused boolean default false)
returns public.auctions
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
begin
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  if a.status = 'live' or (p_allow_paused and a.status = 'paused') then
    return a;
  end if;
  if a.status = 'paused' then raise exception 'KPL_AUCTION_PAUSED'; end if;
  raise exception 'KPL_AUCTION_NOT_LIVE';
end $$;

-- ---------------------------------------------------------------------------
-- Pool management
-- ---------------------------------------------------------------------------
create or replace function public.auction_add_to_pool(
  p_auction uuid, p_player_ids uuid[], p_category uuid default null, p_base_price bigint default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  next_seq integer;
  price bigint;
  pid uuid;
  added integer := 0;
begin
  perform public.require_permission('manage_pool');
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  if a.status = 'completed' then raise exception 'KPL_RULE: this auction has ended'; end if;

  price := coalesce(p_base_price,
                    (select base_price from public.player_categories where id = p_category),
                    (select default_base_price from public.auction_settings limit 1));
  select coalesce(max(sequence), 0) into next_seq from public.auction_lots where auction_id = p_auction;

  foreach pid in array p_player_ids loop
    if not exists (select 1 from public.players where id = pid and status = 'approved' and auction_eligible and not is_archived) then
      raise exception 'KPL_RULE: only approved, auction-eligible players can join the pool';
    end if;
    if exists (select 1 from public.team_members where player_id = pid) then
      raise exception 'KPL_RULE: % is already in a squad', (select registration_id from public.players where id = pid);
    end if;
    if exists (select 1 from public.auction_lots where auction_id = p_auction and player_id = pid) then
      continue;
    end if;
    next_seq := next_seq + 1;
    perform public.kpl_enter_internal();
    insert into public.auction_lots (auction_id, player_id, category_id, base_price, sequence)
    values (p_auction, pid, p_category, price, next_seq);
    added := added + 1;
  end loop;

  perform public.log_audit('auction.pool_add', 'auctions', p_auction::text,
    jsonb_build_object('players', added, 'category', p_category, 'base_price', price));
  return added;
end $$;

create or replace function public.auction_remove_from_pool(p_lot uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
begin
  perform public.require_permission('manage_pool');
  select * into l from public.auction_lots where id = p_lot for update;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  if l.status <> 'queued' or exists (select 1 from public.bids where lot_id = p_lot) then
    raise exception 'KPL_RULE: only queued players without bids can be removed from the pool';
  end if;
  delete from public.auction_lots where id = p_lot;
  perform public.log_audit('auction.pool_remove', 'auction_lots', p_lot::text,
    jsonb_build_object('player_id', l.player_id, 'auction_id', l.auction_id));
end $$;

create or replace function public.auction_reorder_pool(p_auction uuid, p_lot_ids uuid[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  i integer;
begin
  perform public.require_permission('manage_pool');
  perform 1 from public.auctions where id = p_auction for update;
  perform public.kpl_enter_internal();
  -- Move out of the way first so sequences never collide mid-update.
  update public.auction_lots set sequence = sequence + 1000000 where auction_id = p_auction;
  for i in 1 .. coalesce(array_length(p_lot_ids, 1), 0) loop
    update public.auction_lots set sequence = i where id = p_lot_ids[i] and auction_id = p_auction;
  end loop;
  -- Anything not listed keeps its relative order after the listed lots.
  with rest as (
    select id, row_number() over (order by sequence) + coalesce(array_length(p_lot_ids, 1), 0) as rn
    from public.auction_lots where auction_id = p_auction and sequence > 1000000
  )
  update public.auction_lots l set sequence = rest.rn from rest where l.id = rest.id;
  perform public.log_audit('auction.pool_reorder', 'auctions', p_auction::text, '{}'::jsonb);
end $$;

-- Randomise the order of queued lots (optionally within one category).
create or replace function public.auction_shuffle_pool(p_auction uuid, p_category uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
begin
  perform public.require_permission('manage_pool');
  select array_agg(id order by
           case when status = 'queued' and (p_category is null or category_id = p_category) then 1 else 0 end,
           case when status = 'queued' and (p_category is null or category_id = p_category) then random() else sequence end)
    into ids
  from public.auction_lots where auction_id = p_auction;
  -- Keep non-shuffled lots first in their original order, shuffled ones after.
  perform public.auction_reorder_pool(p_auction, ids);
end $$;

-- ---------------------------------------------------------------------------
-- Live auction controls
-- ---------------------------------------------------------------------------
create or replace function public.auction_start(p_auction uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
begin
  perform public.require_permission('run_auction');
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  if a.status not in ('scheduled', 'completed') then
    raise exception 'KPL_RULE: the auction is already running';
  end if;
  if exists (select 1 from public.auctions where status in ('live', 'paused') and id <> p_auction) then
    raise exception 'KPL_RULE: another auction is already running';
  end if;
  perform public.kpl_enter_internal();
  update public.auctions
     set status = 'live', started_at = coalesce(started_at, now()), ended_at = null,
         timer_ends_at = null, paused_remaining_ms = null
   where id = p_auction;
  perform public.auction_event(p_auction, null, 'auction_started', 'The auction is live');
  perform public.log_audit('auction.start', 'auctions', p_auction::text, '{}'::jsonb);
end $$;

create or replace function public.auction_pause(p_auction uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
begin
  perform public.require_permission('run_auction');
  a := public.lock_running_auction(p_auction);
  perform public.kpl_enter_internal();
  update public.auctions
     set status = 'paused',
         paused_remaining_ms = case when timer_ends_at is null then null
                                    else greatest(0, (extract(epoch from (timer_ends_at - now())) * 1000)::integer) end,
         timer_ends_at = null
   where id = p_auction;
  perform public.auction_event(p_auction, a.current_lot_id, 'auction_paused', 'Auction paused');
  perform public.log_audit('auction.pause', 'auctions', p_auction::text, '{}'::jsonb);
end $$;

create or replace function public.auction_resume(p_auction uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
begin
  perform public.require_permission('run_auction');
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  if a.status <> 'paused' then raise exception 'KPL_RULE: the auction is not paused'; end if;
  perform public.kpl_enter_internal();
  update public.auctions
     set status = 'live',
         timer_ends_at = case when paused_remaining_ms is null then null
                              else now() + make_interval(secs => greatest(paused_remaining_ms, 5000) / 1000.0) end,
         paused_remaining_ms = null
   where id = p_auction;
  perform public.auction_event(p_auction, a.current_lot_id, 'auction_resumed', 'Auction resumed');
  perform public.log_audit('auction.resume', 'auctions', p_auction::text, '{}'::jsonb);
end $$;

-- Return the spotlight lot (if any) to the queue. Refuses while it has bids.
create or replace function public.auction_release_current(a public.auctions)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
begin
  if a.current_lot_id is null then return; end if;
  select * into l from public.auction_lots where id = a.current_lot_id for update;
  if l.status = 'live' then
    if l.current_bid is not null then
      raise exception 'KPL_RULE: the current player has bids — confirm the sale or cancel the bids first';
    end if;
    perform public.kpl_enter_internal();
    update public.auction_lots set status = case when round > 1 then 'unsold'::public.lot_status else 'queued' end,
           opened_at = null
     where id = l.id;
  end if;
end $$;

create or replace function public.auction_open_lot(p_lot uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
  s public.auction_settings;
begin
  perform public.require_permission('run_auction');
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  a := public.lock_running_auction(l.auction_id);
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status = 'live' and a.current_lot_id = l.id then
    return;
  end if;
  if l.status not in ('queued', 'unsold') then
    raise exception 'KPL_RULE: this player is % and cannot be opened', l.status;
  end if;
  if exists (select 1 from public.team_members where player_id = l.player_id) then
    raise exception 'KPL_RULE: this player is already in a squad';
  end if;

  perform public.auction_release_current(a);
  select * into s from public.auction_settings limit 1;
  perform public.kpl_enter_internal();
  update public.auction_lots
     set status = 'live',
         round = case when l.status = 'unsold' then round + 1 else round end,
         current_bid = null, current_team_id = null, bid_count = 0,
         opened_at = now(), closed_at = null
   where id = l.id;
  update public.auctions
     set current_lot_id = l.id,
         timer_ends_at = case when s.lot_timer_seconds > 0 then now() + make_interval(secs => s.lot_timer_seconds) end
   where id = a.id;
  perform public.auction_event(a.id, l.id, 'lot_opened',
    (select full_name from public.players where id = l.player_id) || ' is up for auction',
    jsonb_build_object('base_price', l.base_price, 'reauction', l.status = 'unsold'));
end $$;

create or replace function public.auction_next_lot(p_auction uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  cur_seq integer;
  nxt uuid;
begin
  perform public.require_permission('run_auction');
  a := public.lock_running_auction(p_auction);
  select sequence into cur_seq from public.auction_lots where id = a.current_lot_id;
  select id into nxt from public.auction_lots
   where auction_id = p_auction and status = 'queued' and id is distinct from a.current_lot_id
   order by (sequence > coalesce(cur_seq, 0)) desc, sequence
   limit 1;
  if nxt is null then
    perform public.auction_release_current(a);
    perform public.kpl_enter_internal();
    update public.auctions set current_lot_id = null, timer_ends_at = null where id = p_auction;
    perform public.auction_event(p_auction, null, 'pool_exhausted', 'No more players in the queue');
    return null;
  end if;
  perform public.auction_open_lot(nxt);
  return nxt;
end $$;

create or replace function public.auction_previous_lot(p_auction uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  cur_seq integer;
  prv uuid;
begin
  perform public.require_permission('run_auction');
  a := public.lock_running_auction(p_auction);
  select sequence into cur_seq from public.auction_lots where id = a.current_lot_id;
  select id into prv from public.auction_lots
   where auction_id = p_auction and status in ('queued', 'unsold')
     and id is distinct from a.current_lot_id
     and (cur_seq is null or sequence < cur_seq)
   order by sequence desc
   limit 1;
  if prv is null then
    raise exception 'KPL_RULE: there is no earlier queued or unsold player to return to';
  end if;
  perform public.auction_open_lot(prv);
  return prv;
end $$;

create or replace function public.auction_place_bid(
  p_lot uuid, p_team uuid, p_amount bigint, p_expected_current bigint default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
  t public.teams;
  s public.auction_settings;
  min_bid bigint;
  cat_cap integer;
  cat_count integer;
  bid_id bigint;
begin
  perform public.require_permission('run_auction');
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;

  -- Lock order: auction → lot → team (same everywhere to avoid deadlocks).
  a := public.lock_running_auction(l.auction_id);
  select * into l from public.auction_lots where id = p_lot for update;
  select * into t from public.teams where id = p_team for update;
  select * into s from public.auction_settings limit 1;

  if t.id is null or not t.is_active then raise exception 'KPL_NOT_FOUND: team'; end if;
  if l.status <> 'live' or a.current_lot_id is distinct from l.id then
    raise exception 'KPL_LOT_NOT_LIVE';
  end if;
  if s.block_bids_after_timer and a.timer_ends_at is not null and now() > a.timer_ends_at then
    raise exception 'KPL_TIMER_EXPIRED';
  end if;
  if p_expected_current is distinct from l.current_bid then
    raise exception 'KPL_STALE_BID: the bid has changed to %', coalesce(public.fmt_amount(l.current_bid), 'no bid');
  end if;
  if l.current_team_id = t.id then
    raise exception 'KPL_RULE: % already holds the highest bid', t.name;
  end if;

  min_bid := public.lot_min_next_bid(l);
  if p_amount < min_bid then
    raise exception 'KPL_BID_TOO_LOW: minimum bid is %', public.fmt_amount(min_bid);
  end if;
  if not s.allow_jump_bids and p_amount <> min_bid then
    raise exception 'KPL_RULE: jump bids are disabled; the next bid must be %', public.fmt_amount(min_bid);
  end if;
  if t.players_bought >= public.team_squad_limit(t) then
    raise exception 'KPL_SQUAD_FULL: % has filled its squad', t.name;
  end if;
  if p_amount > public.team_max_bid(t) then
    raise exception 'KPL_INSUFFICIENT_PURSE: % can bid at most %', t.name, public.fmt_amount(public.team_max_bid(t));
  end if;
  if l.category_id is not null then
    select max_per_team into cat_cap from public.player_categories where id = l.category_id;
    if cat_cap is not null then
      select count(*) into cat_count
      from public.team_members tm join public.auction_lots x on x.id = tm.lot_id
      where tm.team_id = t.id and x.category_id = l.category_id;
      if cat_count >= cat_cap then
        raise exception 'KPL_CATEGORY_LIMIT: % already has % player(s) in this category', t.name, cat_count;
      end if;
    end if;
  end if;

  insert into public.bids (auction_id, lot_id, round, team_id, amount, placed_by)
  values (a.id, l.id, l.round, t.id, p_amount, auth.uid())
  returning id into bid_id;

  perform public.kpl_enter_internal();
  update public.auction_lots
     set current_bid = p_amount, current_team_id = t.id, bid_count = bid_count + 1
   where id = l.id;
  if s.bid_timer_seconds > 0 then
    update public.auctions
       set timer_ends_at = greatest(coalesce(timer_ends_at, now()), now() + make_interval(secs => s.bid_timer_seconds))
     where id = a.id;
  end if;
  perform public.auction_event(a.id, l.id, 'bid', t.name || ' bids ' || public.fmt_amount(p_amount),
    jsonb_build_object('team_id', t.id, 'amount', p_amount, 'bid_id', bid_id));

  return jsonb_build_object('bid_id', bid_id, 'amount', p_amount, 'team_id', t.id,
                            'next_min_bid', p_amount + public.bid_increment(p_amount));
end $$;

create or replace function public.auction_cancel_last_bid(p_lot uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
  b public.bids;
  prev public.bids;
  s public.auction_settings;
begin
  perform public.require_permission('run_auction');
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then
    raise exception 'KPL_VALIDATION: a reason is required to cancel a bid';
  end if;
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  a := public.lock_running_auction(l.auction_id, true);
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status <> 'live' then raise exception 'KPL_LOT_NOT_LIVE'; end if;

  select * into b from public.bids
   where lot_id = l.id and round = l.round and not is_cancelled
   order by id desc limit 1 for update;
  if b.id is null then raise exception 'KPL_RULE: there is no bid to cancel'; end if;

  update public.bids
     set is_cancelled = true, cancelled_by = auth.uid(), cancelled_at = now(), cancel_reason = btrim(p_reason)
   where id = b.id;

  select * into prev from public.bids
   where lot_id = l.id and round = l.round and not is_cancelled
   order by id desc limit 1;

  select * into s from public.auction_settings limit 1;
  perform public.kpl_enter_internal();
  update public.auction_lots
     set current_bid = prev.amount, current_team_id = prev.team_id, bid_count = greatest(bid_count - 1, 0)
   where id = l.id;
  if a.status = 'live' and s.bid_timer_seconds > 0 then
    update public.auctions set timer_ends_at = now() + make_interval(secs => s.bid_timer_seconds) where id = a.id;
  end if;

  perform public.auction_event(a.id, l.id, 'bid_cancelled',
    'Bid of ' || public.fmt_amount(b.amount) || ' by ' || (select name from public.teams where id = b.team_id) || ' cancelled',
    jsonb_build_object('bid_id', b.id, 'reason', p_reason));
  perform public.log_audit('auction.bid_cancel', 'bids', b.id::text,
    jsonb_build_object('lot_id', l.id, 'amount', b.amount, 'team_id', b.team_id, 'reason', p_reason));
end $$;

create or replace function public.auction_confirm_sale(
  p_lot uuid, p_expected_amount bigint, p_expected_team uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
  t public.teams;
  p public.players;
begin
  perform public.require_permission('run_auction');
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  a := public.lock_running_auction(l.auction_id, true);
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status <> 'live' then raise exception 'KPL_LOT_NOT_LIVE'; end if;
  if l.current_bid is null or l.current_team_id is null then
    raise exception 'KPL_RULE: there is no bid to accept — mark the player unsold instead';
  end if;
  if l.current_bid <> p_expected_amount or l.current_team_id <> p_expected_team then
    raise exception 'KPL_STALE_BID: the highest bid changed to % — review before selling', public.fmt_amount(l.current_bid);
  end if;

  select * into t from public.teams where id = l.current_team_id for update;
  if t.purse_spent + l.current_bid > t.initial_purse then
    raise exception 'KPL_INSUFFICIENT_PURSE: % cannot afford this purchase', t.name;
  end if;
  if t.players_bought >= public.team_squad_limit(t) then
    raise exception 'KPL_SQUAD_FULL: % has filled its squad', t.name;
  end if;
  select * into p from public.players where id = l.player_id for update;

  perform public.kpl_enter_internal();
  update public.auction_lots
     set status = 'sold', sold_price = current_bid, sold_team_id = current_team_id,
         sold_at = now(), closed_at = now()
   where id = l.id;
  update public.teams
     set purse_spent = purse_spent + l.current_bid, players_bought = players_bought + 1
   where id = t.id;
  insert into public.team_members (team_id, player_id, acquisition, price, lot_id)
  values (t.id, l.player_id, 'auction', l.current_bid, l.id);
  update public.auctions set current_lot_id = null, timer_ends_at = null where id = a.id;

  perform public.auction_event(a.id, l.id, 'sold',
    p.full_name || ' SOLD to ' || t.name || ' for ' || public.fmt_amount(l.current_bid),
    jsonb_build_object('team_id', t.id, 'amount', l.current_bid, 'player_id', p.id));
  perform public.log_audit('auction.sold', 'auction_lots', l.id::text,
    jsonb_build_object('player', p.registration_id, 'team', t.name, 'amount', l.current_bid));

  return jsonb_build_object('lot_id', l.id, 'team_id', t.id, 'amount', l.current_bid,
                            'purse_remaining', t.initial_purse - t.purse_spent - l.current_bid);
end $$;

create or replace function public.auction_mark_unsold(p_lot uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
begin
  perform public.require_permission('run_auction');
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  a := public.lock_running_auction(l.auction_id, true);
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status not in ('live', 'queued') then raise exception 'KPL_RULE: only queued or live players can be marked unsold'; end if;
  if l.current_bid is not null then
    raise exception 'KPL_RULE: this player has an active bid — sell or cancel the bids first';
  end if;
  perform public.kpl_enter_internal();
  update public.auction_lots set status = 'unsold', closed_at = now() where id = l.id;
  if a.current_lot_id = l.id then
    update public.auctions set current_lot_id = null, timer_ends_at = null where id = a.id;
  end if;
  perform public.auction_event(a.id, l.id, 'unsold',
    (select full_name from public.players where id = l.player_id) || ' goes UNSOLD');
  perform public.log_audit('auction.unsold', 'auction_lots', l.id::text, '{}'::jsonb);
end $$;

create or replace function public.auction_withdraw_lot(p_lot uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
begin
  perform public.require_permission('run_auction');
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then
    raise exception 'KPL_VALIDATION: a reason is required to withdraw a player';
  end if;
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  select * into a from public.auctions where id = l.auction_id for update;
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status not in ('queued', 'live', 'unsold') then
    raise exception 'KPL_RULE: a % player cannot be withdrawn', l.status;
  end if;
  if l.current_bid is not null then
    raise exception 'KPL_RULE: cancel the active bids before withdrawing this player';
  end if;
  perform public.kpl_enter_internal();
  update public.auction_lots set status = 'withdrawn', closed_at = now(),
         notes = concat_ws(E'\n', notes, 'Withdrawn: ' || btrim(p_reason))
   where id = l.id;
  if a.current_lot_id = l.id then
    update public.auctions set current_lot_id = null, timer_ends_at = null where id = a.id;
  end if;
  perform public.auction_event(a.id, l.id, 'withdrawn',
    (select full_name from public.players where id = l.player_id) || ' withdrawn from the auction',
    jsonb_build_object('reason', p_reason));
  perform public.log_audit('auction.withdraw', 'auction_lots', l.id::text, jsonb_build_object('reason', p_reason));
end $$;

-- Put an unsold or withdrawn player back at the end of the queue.
create or replace function public.auction_reauction_lot(p_lot uuid, p_base_price bigint default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  next_seq integer;
begin
  perform public.require_permission('run_auction');
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  perform 1 from public.auctions where id = l.auction_id for update;
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status not in ('unsold', 'withdrawn') then
    raise exception 'KPL_RULE: only unsold or withdrawn players can be re-auctioned';
  end if;
  if p_base_price is not null and p_base_price < 0 then
    raise exception 'KPL_VALIDATION: base price must be positive';
  end if;
  select coalesce(max(sequence), 0) + 1 into next_seq from public.auction_lots where auction_id = l.auction_id;
  perform public.kpl_enter_internal();
  update public.auction_lots
     set status = 'queued', round = round + 1, sequence = next_seq,
         current_bid = null, current_team_id = null, bid_count = 0, opened_at = null, closed_at = null,
         base_price = coalesce(p_base_price, base_price)
   where id = l.id;
  perform public.auction_event(l.auction_id, l.id, 'requeued',
    (select full_name from public.players where id = l.player_id) || ' re-entered the auction queue');
  perform public.log_audit('auction.reauction', 'auction_lots', l.id::text,
    jsonb_build_object('base_price', coalesce(p_base_price, l.base_price)));
end $$;

create or replace function public.auction_reset_timer(p_auction uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  s public.auction_settings;
begin
  perform public.require_permission('run_auction');
  a := public.lock_running_auction(p_auction);
  if a.current_lot_id is null then raise exception 'KPL_RULE: no player is on the block'; end if;
  select * into s from public.auction_settings limit 1;
  perform public.kpl_enter_internal();
  update public.auctions
     set timer_ends_at = now() + make_interval(secs => greatest(s.bid_timer_seconds, s.lot_timer_seconds, 10))
   where id = p_auction;
  perform public.auction_event(p_auction, a.current_lot_id, 'timer_reset', 'Bidding clock restarted');
end $$;

-- Super Admin correction: undo a confirmed sale.
create or replace function public.auction_reverse_sale(p_lot uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  t public.teams;
begin
  perform public.require_permission('reverse_sales');
  if coalesce(char_length(btrim(p_reason)), 0) < 5 then
    raise exception 'KPL_VALIDATION: a reason is required to reverse a sale';
  end if;
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  perform 1 from public.auctions where id = l.auction_id for update;
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status <> 'sold' then raise exception 'KPL_RULE: this player was not sold'; end if;
  select * into t from public.teams where id = l.sold_team_id for update;

  perform public.kpl_enter_internal();
  update public.teams
     set purse_spent = purse_spent - l.sold_price, players_bought = players_bought - 1,
         captain_player_id = case when captain_player_id = l.player_id then null else captain_player_id end
   where id = t.id;
  delete from public.team_members where player_id = l.player_id and lot_id = l.id;
  update public.auction_lots
     set status = 'unsold', sold_price = null, sold_team_id = null, sold_at = null,
         current_bid = null, current_team_id = null, bid_count = 0,
         notes = concat_ws(E'\n', notes, 'Sale reversed: ' || btrim(p_reason))
   where id = l.id;
  update public.bids set is_cancelled = true, cancelled_by = auth.uid(), cancelled_at = now(),
         cancel_reason = 'Sale reversed: ' || btrim(p_reason)
   where lot_id = l.id and round = l.round and not is_cancelled;

  perform public.auction_event(l.auction_id, l.id, 'sale_reversed',
    'Sale of ' || (select full_name from public.players where id = l.player_id) || ' to ' || t.name || ' reversed',
    jsonb_build_object('reason', p_reason, 'amount', l.sold_price));
  perform public.log_audit('auction.sale_reversed', 'auction_lots', l.id::text,
    jsonb_build_object('team', t.name, 'amount', l.sold_price, 'reason', p_reason));
end $$;

create or replace function public.auction_end(p_auction uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
begin
  perform public.require_permission('run_auction');
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  if a.status not in ('live', 'paused') then raise exception 'KPL_AUCTION_NOT_LIVE'; end if;
  perform public.auction_release_current(a);
  perform public.kpl_enter_internal();
  update public.auctions
     set status = 'completed', ended_at = now(), current_lot_id = null, timer_ends_at = null, paused_remaining_ms = null
   where id = p_auction;
  perform public.auction_event(p_auction, null, 'auction_ended', 'The auction has concluded');
  perform public.log_audit('auction.end', 'auctions', p_auction::text, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- Direct squad management (outside the auction)
-- ---------------------------------------------------------------------------
create or replace function public.team_assign_player(p_team uuid, p_player uuid, p_price bigint default 0,
                                                     p_type public.acquisition_type default 'direct')
returns void
language plpgsql security definer set search_path = public as $$
declare
  t public.teams;
  p public.players;
begin
  perform public.require_permission('manage_teams');
  if p_type = 'auction' then raise exception 'KPL_RULE: auction purchases are made in the auction room'; end if;
  if coalesce(p_price, 0) < 0 then raise exception 'KPL_VALIDATION: price cannot be negative'; end if;
  select * into t from public.teams where id = p_team for update;
  if not found then raise exception 'KPL_NOT_FOUND: team'; end if;
  select * into p from public.players where id = p_player for update;
  if not found or p.status <> 'approved' or p.is_archived then
    raise exception 'KPL_RULE: only approved players can join a squad';
  end if;
  if exists (select 1 from public.team_members where player_id = p_player) then
    raise exception 'KPL_RULE: this player is already in a squad';
  end if;
  if exists (select 1 from public.auction_lots where player_id = p_player and status in ('queued', 'live')) then
    raise exception 'KPL_RULE: remove this player from the auction pool first';
  end if;
  if t.players_bought >= public.team_squad_limit(t) then
    raise exception 'KPL_SQUAD_FULL: % has filled its squad', t.name;
  end if;
  if t.purse_spent + coalesce(p_price, 0) > t.initial_purse then
    raise exception 'KPL_INSUFFICIENT_PURSE: % cannot afford this', t.name;
  end if;
  perform public.kpl_enter_internal();
  insert into public.team_members (team_id, player_id, acquisition, price) values (t.id, p.id, p_type, coalesce(p_price, 0));
  update public.teams set purse_spent = purse_spent + coalesce(p_price, 0), players_bought = players_bought + 1 where id = t.id;
  perform public.log_audit('team.assign_player', 'teams', t.id::text,
    jsonb_build_object('player', p.registration_id, 'price', p_price, 'type', p_type));
end $$;

create or replace function public.team_release_player(p_member uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.team_members;
begin
  perform public.require_permission('manage_teams');
  select * into m from public.team_members where id = p_member for update;
  if not found then raise exception 'KPL_NOT_FOUND: squad member'; end if;
  if m.acquisition = 'auction' then
    raise exception 'KPL_RULE: auction purchases can only be reversed by a Super Admin from the auction reports';
  end if;
  perform 1 from public.teams where id = m.team_id for update;
  perform public.kpl_enter_internal();
  delete from public.team_members where id = m.id;
  update public.teams
     set purse_spent = purse_spent - m.price, players_bought = players_bought - 1,
         captain_player_id = case when captain_player_id = m.player_id then null else captain_player_id end
   where id = m.team_id;
  perform public.log_audit('team.release_player', 'teams', m.team_id::text,
    jsonb_build_object('player_id', m.player_id, 'price', m.price));
end $$;

-- ---------------------------------------------------------------------------
-- Snapshot for the control room / broadcast screen
-- ---------------------------------------------------------------------------
create or replace function public.get_auction_state(p_auction uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a public.auctions;
  l public.auction_lots;
  result jsonb;
begin
  if not (public.has_permission('run_auction') or public.has_permission('view_auction_reports')
          or public.has_permission('manage_pool')) then
    raise exception 'KPL_FORBIDDEN' using errcode = '42501';
  end if;
  select * into a from public.auctions where id = p_auction;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  select * into l from public.auction_lots where id = a.current_lot_id;

  select jsonb_build_object(
    'server_time', now(),
    'auction', to_jsonb(a),
    'settings', (select to_jsonb(s) from public.auction_settings s limit 1),
    'current', case when l.id is null then null else jsonb_build_object(
        'lot', to_jsonb(l),
        'min_next_bid', public.lot_min_next_bid(l),
        'increment', public.bid_increment(coalesce(l.current_bid, l.base_price)),
        'category', (select to_jsonb(c) from public.player_categories c where c.id = l.category_id),
        'player', (select jsonb_build_object(
            'id', p.id, 'registration_id', p.registration_id, 'full_name', p.full_name,
            'age', public.player_age(p.date_of_birth), 'city', p.city,
            'playing_role', p.playing_role, 'batting_style', p.batting_style, 'bowling_style', p.bowling_style,
            'experience_years', p.experience_years, 'experience_summary', p.experience_summary,
            'previous_tournaments', p.previous_tournaments, 'achievements', p.achievements,
            'skill_level', p.skill_level, 'photo_path', p.photo_path, 'action_photo_path', p.action_photo_path)
          from public.players p where p.id = l.player_id),
        'bids', coalesce((select jsonb_agg(x order by x.id desc) from (
            select b.id, b.amount, b.team_id, b.created_at, b.is_cancelled, b.cancel_reason, tm.name as team_name,
                   tm.short_name, tm.primary_color
            from public.bids b join public.teams tm on tm.id = b.team_id
            where b.lot_id = l.id and b.round = l.round
            order by b.id desc limit 25) x), '[]'::jsonb)
      ) end,
    'teams', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'short_name', t.short_name, 'logo_path', t.logo_path,
        'primary_color', t.primary_color, 'secondary_color', t.secondary_color,
        'initial_purse', t.initial_purse, 'purse_spent', t.purse_spent,
        'purse_remaining', t.initial_purse - t.purse_spent,
        'max_bid', public.team_max_bid(t),
        'players_bought', t.players_bought, 'squad_limit', public.team_squad_limit(t))
        order by t.sort_order, t.name)
      from public.teams t where t.is_active), '[]'::jsonb),
    'counts', (select jsonb_build_object(
        'total', count(*),
        'queued', count(*) filter (where status = 'queued'),
        'live', count(*) filter (where status = 'live'),
        'sold', count(*) filter (where status = 'sold'),
        'unsold', count(*) filter (where status = 'unsold'),
        'withdrawn', count(*) filter (where status = 'withdrawn'),
        'total_spent', coalesce(sum(sold_price), 0))
      from public.auction_lots where auction_id = a.id),
    'upcoming', coalesce((select jsonb_agg(u order by u.sequence) from (
        select x.id, x.sequence, x.base_price, p.full_name, p.registration_id, p.playing_role, c.name as category
        from public.auction_lots x join public.players p on p.id = x.player_id
        left join public.player_categories c on c.id = x.category_id
        where x.auction_id = a.id and x.status = 'queued'
        order by x.sequence limit 8) u), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e order by e.id desc) from (
        select id, event_type, message, data, created_at from public.auction_events
        where auction_id = a.id order by id desc limit 30) e), '[]'::jsonb)
  ) into result;
  return result;
end $$;
