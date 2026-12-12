-- KPL 2027 — auction room state includes the most recently closed lot, so
-- the big-screen display can show the SOLD / UNSOLD moment after the engine
-- has cleared the spotlight.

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
    'last_closed', (select jsonb_build_object(
        'lot_id', x.id, 'status', x.status, 'sold_price', x.sold_price, 'closed_at', x.closed_at, 'base_price', x.base_price,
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
