-- KPL 2027 — "category draw" auction format, the way KPL has always run its
-- auction:
--   * the organisers put a category on the board (for example "Black Horse",
--     four players at a ₹300 base price);
--   * a chit is drawn at random from that category's players and the drawn
--     player is auctioned;
--   * a player nobody bids for goes to the garage and comes back for bidding
--     once the rest of the category has been auctioned, round after round;
--   * every team takes one player per category, and when one player and one
--     team are left, that player joins that team at the average price the
--     other teams paid in the category.
-- The original queue format (one player after another in pool order) is
-- unchanged and stays the default.

alter table public.auctions
  add column format text not null default 'queue' check (format in ('queue', 'category_draw')),
  add column current_category_id uuid references public.player_categories (id) on delete set null;

-- A lot sold by assignment (the last player of a category at the average
-- price) rather than by bidding.
alter table public.auction_lots
  add column assigned boolean not null default false;

-- Outside the engine an auction can be renamed and rescheduled, and its
-- format chosen while it has not started.
create or replace function public.auctions_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.kpl_internal() then
    if (to_jsonb(new) - array['name', 'scheduled_at', 'format', 'updated_at'])
       is distinct from (to_jsonb(old) - array['name', 'scheduled_at', 'format', 'updated_at']) then
      raise exception 'KPL_FORBIDDEN: auction state is controlled by the auction engine' using errcode = '42501';
    end if;
    if new.format is distinct from old.format and old.status <> 'scheduled' then
      raise exception 'KPL_RULE: the auction format can only be changed before the auction starts';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- A lot that stops being sold (a reversed sale) is no longer an assignment.
create or replace function public.auction_lots_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.kpl_internal() then
    if new.status <> 'sold' then new.assigned := false; end if;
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

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- How many players a team may take from a category. In a category-draw
-- auction every team takes one per category unless the category sets its own
-- limit.
create or replace function public.category_team_cap(p_format text, p_category uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when p_category is null then null else
    coalesce((select max_per_team from public.player_categories where id = p_category),
             case when p_format = 'category_draw' then 1 end) end
$$;

create or replace function public.team_category_count(p_team uuid, p_category uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer
  from public.team_members tm join public.auction_lots x on x.id = tm.lot_id
  where tm.team_id = p_team and x.category_id = p_category
$$;

-- Average price paid at auction (not assignments) in a category, rounded to
-- the rupee. Null until someone has been bought.
create or replace function public.category_average_price(p_auction uuid, p_category uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select round(avg(sold_price))::bigint
  from public.auction_lots
  where auction_id = p_auction and category_id = p_category and status = 'sold' and not assigned
$$;

-- Active teams that can still take a player from the category.
create or replace function public.category_open_teams(p_auction public.auctions, p_category uuid)
returns setof public.teams language sql stable security definer set search_path = public as $$
  select t.* from public.teams t
  where t.is_active
    and t.players_bought < public.team_squad_limit(t)
    and (public.category_team_cap(p_auction.format, p_category) is null
         or public.team_category_count(t.id, p_category) < public.category_team_cap(p_auction.format, p_category))
  order by t.sort_order, t.name
$$;

-- ---------------------------------------------------------------------------
-- Bidding: respect the one-per-category rule of category-draw auctions
-- ---------------------------------------------------------------------------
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
  cat_cap := public.category_team_cap(a.format, l.category_id);
  if cat_cap is not null then
    cat_count := public.team_category_count(t.id, l.category_id);
    if cat_count >= cat_cap then
      raise exception 'KPL_CATEGORY_LIMIT: % already has % player(s) in this category', t.name, cat_count;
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

-- ---------------------------------------------------------------------------
-- Category draw commands
-- ---------------------------------------------------------------------------

-- Put a category on the board (null clears the board).
create or replace function public.auction_set_category(p_auction uuid, p_category uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  c public.player_categories;
  n integer;
begin
  perform public.require_permission('run_auction');
  a := public.lock_running_auction(p_auction, true);
  if a.format <> 'category_draw' then
    raise exception 'KPL_RULE: this auction runs in queue order; categories are not drawn';
  end if;
  if p_category is not null then
    select * into c from public.player_categories where id = p_category;
    if not found then raise exception 'KPL_NOT_FOUND: category'; end if;
    select count(*) into n from public.auction_lots where auction_id = a.id and category_id = p_category;
    if n = 0 then raise exception 'KPL_RULE: no players in this auction belong to %', c.name; end if;
  end if;
  if a.current_category_id is not distinct from p_category then return; end if;

  perform public.auction_release_current(a);
  perform public.kpl_enter_internal();
  update public.auctions
     set current_category_id = p_category, current_lot_id = null, timer_ends_at = null
   where id = a.id;
  if p_category is null then
    perform public.auction_event(a.id, null, 'category_cleared', 'Category board cleared');
  else
    perform public.auction_event(a.id, null, 'category_opened',
      c.name || ': ' || n || ' player' || case when n = 1 then '' else 's' end || ', base price ' || public.fmt_amount(c.base_price),
      jsonb_build_object('category_id', c.id, 'players', n));
  end if;
end $$;

-- Draw a chit: open a random player from the category on the board. Players
-- not yet auctioned come first; once they are all done, the garage (players
-- with no bids) is drawn from, round after round.
create or replace function public.auction_draw_lot(p_auction uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  cur public.auction_lots;
  picked uuid;
  from_garage boolean := false;
  candidates jsonb;
  remaining integer;
  open_teams integer;
  pname text;
begin
  perform public.require_permission('run_auction');
  a := public.lock_running_auction(p_auction);
  if a.format <> 'category_draw' then
    raise exception 'KPL_RULE: this auction runs in queue order; use Next player';
  end if;
  if a.current_category_id is null then
    raise exception 'KPL_RULE: put a category on the board first';
  end if;
  if a.current_lot_id is not null then
    select * into cur from public.auction_lots where id = a.current_lot_id;
    if cur.status = 'live' then
      raise exception 'KPL_RULE: finish the current player first: sell, or send to the garage';
    end if;
  end if;

  select count(*) into open_teams from public.category_open_teams(a, a.current_category_id);
  if open_teams = 0 then
    raise exception 'KPL_RULE: every team already has its player from this category';
  end if;
  select count(*) into remaining from public.auction_lots
   where auction_id = a.id and category_id = a.current_category_id and status in ('queued', 'unsold');
  if remaining = 0 then
    raise exception 'KPL_RULE: no players are left in this category';
  end if;
  if remaining = 1 and open_teams = 1 then
    raise exception 'KPL_RULE: one player and one team are left; give the last player at the average price';
  end if;

  select coalesce(jsonb_agg(id), '[]'::jsonb) into candidates from public.auction_lots
   where auction_id = a.id and category_id = a.current_category_id and status = 'queued';
  if jsonb_array_length(candidates) = 0 then
    from_garage := true;
    select coalesce(jsonb_agg(id), '[]'::jsonb) into candidates from public.auction_lots
     where auction_id = a.id and category_id = a.current_category_id and status = 'unsold';
  end if;
  select (candidates ->> floor(random() * jsonb_array_length(candidates))::integer)::uuid into picked;

  perform public.auction_open_lot(picked);
  select p.full_name into pname from public.auction_lots x join public.players p on p.id = x.player_id where x.id = picked;
  perform public.auction_event(a.id, picked, 'chit_drawn',
    case when from_garage then 'From the garage: ' else 'Chit drawn: ' end || pname,
    jsonb_build_object('lot_id', picked, 'candidates', candidates, 'garage', from_garage));
  return picked;
end $$;

-- Give a player to a team without bidding: the last player of a category at
-- the average price, or an organisers' decision for a player left in the
-- garage. The same squad, purse and category rules as a sale apply.
create or replace function public.auction_assign_lot(p_lot uuid, p_team uuid, p_price bigint, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l public.auction_lots;
  a public.auctions;
  t public.teams;
  p public.players;
  cap integer;
  avg_price bigint;
begin
  perform public.require_permission('run_auction');
  if p_price is null or p_price < 0 then raise exception 'KPL_VALIDATION: enter a price of 0 or more'; end if;
  select * into l from public.auction_lots where id = p_lot;
  if not found then raise exception 'KPL_NOT_FOUND: lot'; end if;
  a := public.lock_running_auction(l.auction_id, true);
  select * into l from public.auction_lots where id = p_lot for update;
  if l.status not in ('queued', 'unsold', 'live') then
    raise exception 'KPL_RULE: this player is % and cannot be given to a team', l.status;
  end if;
  if l.status = 'live' and l.current_bid is not null then
    raise exception 'KPL_RULE: this player has bids; sell to the highest bidder or undo the bids first';
  end if;
  if exists (select 1 from public.team_members where player_id = l.player_id) then
    raise exception 'KPL_RULE: this player is already in a squad';
  end if;

  select * into t from public.teams where id = p_team for update;
  if t.id is null or not t.is_active then raise exception 'KPL_NOT_FOUND: team'; end if;
  if t.players_bought >= public.team_squad_limit(t) then
    raise exception 'KPL_SQUAD_FULL: % has filled its squad', t.name;
  end if;
  if t.purse_spent + p_price > t.initial_purse then
    raise exception 'KPL_INSUFFICIENT_PURSE: % has only % left', t.name, public.fmt_amount(t.initial_purse - t.purse_spent);
  end if;
  cap := public.category_team_cap(a.format, l.category_id);
  if cap is not null and public.team_category_count(t.id, l.category_id) >= cap then
    raise exception 'KPL_CATEGORY_LIMIT: % already has its player from this category', t.name;
  end if;
  select * into p from public.players where id = l.player_id for update;
  avg_price := public.category_average_price(a.id, l.category_id);

  perform public.kpl_enter_internal();
  update public.auction_lots
     set status = 'sold', sold_price = p_price, sold_team_id = t.id, sold_at = now(), closed_at = now(),
         current_bid = null, current_team_id = null, assigned = true,
         notes = case when p_reason is null or btrim(p_reason) = '' then notes
                      else concat_ws(E'\n', notes, 'Assigned: ' || btrim(p_reason)) end
   where id = l.id;
  update public.teams
     set purse_spent = purse_spent + p_price, players_bought = players_bought + 1
   where id = t.id;
  insert into public.team_members (team_id, player_id, acquisition, price, lot_id)
  values (t.id, l.player_id, 'auction', p_price, l.id);
  if a.current_lot_id = l.id then
    update public.auctions set current_lot_id = null, timer_ends_at = null where id = a.id;
  end if;

  perform public.auction_event(a.id, l.id, 'assigned',
    p.full_name || ' goes to ' || t.name || ' for ' || public.fmt_amount(p_price)
      || case when avg_price is not null and p_price = avg_price then ' (average price)' else '' end,
    jsonb_build_object('team_id', t.id, 'amount', p_price, 'player_id', p.id,
                       'average', avg_price, 'at_average', avg_price is not null and p_price = avg_price));
  perform public.log_audit('auction.assigned', 'auction_lots', l.id::text,
    jsonb_build_object('player', p.registration_id, 'team', t.name, 'amount', p_price, 'average', avg_price, 'reason', p_reason));

  return jsonb_build_object('lot_id', l.id, 'team_id', t.id, 'amount', p_price,
                            'purse_remaining', t.initial_purse - t.purse_spent - p_price);
end $$;

revoke all on function public.auction_set_category(uuid, uuid) from public, anon;
revoke all on function public.auction_draw_lot(uuid) from public, anon;
revoke all on function public.auction_assign_lot(uuid, uuid, bigint, text) from public, anon;
grant execute on function public.auction_set_category(uuid, uuid) to authenticated;
grant execute on function public.auction_draw_lot(uuid) to authenticated;
grant execute on function public.auction_assign_lot(uuid, uuid, bigint, text) to authenticated;
revoke all on function public.category_open_teams(public.auctions, uuid) from public, anon;
revoke all on function public.category_average_price(uuid, uuid) from public, anon;
revoke all on function public.team_category_count(uuid, uuid) from public, anon;
revoke all on function public.category_team_cap(text, uuid) from public, anon;

-- ---------------------------------------------------------------------------
-- Room state: the category board for the control room and the big screen
-- ---------------------------------------------------------------------------
create or replace function public.get_auction_state(p_auction uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a public.auctions;
  l public.auction_lots;
  board jsonb;
  result jsonb;
begin
  if not (public.has_permission('run_auction') or public.has_permission('view_auction_reports')
          or public.has_permission('manage_pool')) then
    raise exception 'KPL_FORBIDDEN' using errcode = '42501';
  end if;
  select * into a from public.auctions where id = p_auction;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  select * into l from public.auction_lots where id = a.current_lot_id;

  if a.current_category_id is not null then
    with lots as (
      select x.*, p.registration_id, p.full_name, p.photo_path, p.playing_role,
             tm.name as team_name, tm.short_name as team_short, tm.primary_color as team_color, tm.logo_path as team_logo
      from public.auction_lots x
      join public.players p on p.id = x.player_id
      left join public.teams tm on tm.id = x.sold_team_id
      where x.auction_id = a.id and x.category_id = a.current_category_id and x.status <> 'withdrawn'
    ),
    open_teams as (
      select t.id, t.name, t.short_name, t.primary_color, t.logo_path, t.sort_order,
             t.initial_purse - t.purse_spent as purse_remaining
      from public.category_open_teams(a, a.current_category_id) t
    ),
    left_lots as (select * from lots where status in ('queued', 'unsold'))
    select jsonb_build_object(
      'category', (select to_jsonb(c) from public.player_categories c where c.id = a.current_category_id),
      'cap', public.category_team_cap(a.format, a.current_category_id),
      'average', public.category_average_price(a.id, a.current_category_id),
      'lots', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'status', x.status, 'round', x.round, 'base_price', x.base_price,
          'sold_price', x.sold_price, 'assigned', x.assigned, 'sequence', x.sequence,
          'player', jsonb_build_object('id', x.player_id, 'registration_id', x.registration_id,
                                       'full_name', x.full_name, 'photo_path', x.photo_path, 'playing_role', x.playing_role),
          'team', case when x.sold_team_id is null then null else jsonb_build_object(
                    'id', x.sold_team_id, 'name', x.team_name, 'short_name', x.team_short,
                    'primary_color', x.team_color, 'logo_path', x.team_logo) end)
          order by x.sequence) from lots x), '[]'::jsonb),
      'open_teams', coalesce((select jsonb_agg(to_jsonb(o) - 'sort_order' order by o.sort_order, o.name) from open_teams o), '[]'::jsonb),
      'last_player', case
          when (select count(*) from left_lots) = 1 and (select count(*) from open_teams) = 1
               and not exists (select 1 from lots where status = 'live') then
            (select jsonb_build_object(
               'lot_id', ll.id, 'player_name', ll.full_name,
               'team_id', o.id, 'team_name', o.name,
               'price', coalesce(public.category_average_price(a.id, a.current_category_id), ll.base_price),
               'from_average', public.category_average_price(a.id, a.current_category_id) is not null,
               'purse_remaining', o.purse_remaining)
             from left_lots ll cross join open_teams o)
        end
    ) into board;
  end if;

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
    'board', board,
    'categories', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'color', c.color, 'base_price', c.base_price,
        'total', k.total, 'sold', k.sold, 'left', k.left_count)
        order by c.sort_order, c.name)
      from public.player_categories c
      join (select category_id, count(*) filter (where status <> 'withdrawn') as total,
                   count(*) filter (where status = 'sold') as sold,
                   count(*) filter (where status in ('queued', 'unsold', 'live')) as left_count
            from public.auction_lots where auction_id = a.id and category_id is not null
            group by category_id) k on k.category_id = c.id), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'short_name', t.short_name, 'logo_path', t.logo_path,
        'primary_color', t.primary_color, 'secondary_color', t.secondary_color,
        'initial_purse', t.initial_purse, 'purse_spent', t.purse_spent,
        'purse_remaining', t.initial_purse - t.purse_spent,
        'max_bid', public.team_max_bid(t),
        'players_bought', t.players_bought, 'squad_limit', public.team_squad_limit(t),
        'category_full', case when l.id is null then false else
          coalesce(public.team_category_count(t.id, l.category_id) >= public.category_team_cap(a.format, l.category_id), false) end)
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
    'last_closed', (select jsonb_build_object(
        'lot_id', x.id, 'status', x.status, 'sold_price', x.sold_price, 'closed_at', x.closed_at, 'base_price', x.base_price,
        'assigned', x.assigned, 'category_id', x.category_id,
        'player', jsonb_build_object('id', p.id, 'registration_id', p.registration_id, 'full_name', p.full_name,
                                     'playing_role', p.playing_role, 'photo_path', p.photo_path),
        'team', case when tm.id is null then null else jsonb_build_object('id', tm.id, 'name', tm.name, 'short_name', tm.short_name,
                     'primary_color', tm.primary_color, 'secondary_color', tm.secondary_color, 'logo_path', tm.logo_path) end)
      from public.auction_lots x join public.players p on p.id = x.player_id
      left join public.teams tm on tm.id = x.sold_team_id
      where x.auction_id = a.id and x.status in ('sold', 'unsold') and x.closed_at is not null
      order by x.closed_at desc limit 1),
    'events', coalesce((select jsonb_agg(e order by e.id desc) from (
        select id, event_type, message, data, created_at from public.auction_events
        where auction_id = a.id order by id desc limit 30) e), '[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.get_auction_state(uuid) from public, anon;
grant execute on function public.get_auction_state(uuid) to authenticated;
