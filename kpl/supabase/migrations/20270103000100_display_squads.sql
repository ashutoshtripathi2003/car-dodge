-- The control room can put every team's squad on the big screen, for the
-- breaks between players and categories.
--   * auctions.display_view says what the big screen shows: the auction
--     ('live', the default) or the squads ('squads').
--   * auction_show_squads() switches it; only staff who run the auction can.
--   * The big screen goes back to the auction by itself when a player is
--     drawn or opened, so a live player is never hidden.
--   * get_auction_squads() lists each active team's players for the screen.
-- Running this file twice does no harm.

alter table public.auctions
  add column if not exists display_view text not null default 'live';
alter table public.auctions drop constraint if exists auctions_display_view_check;
alter table public.auctions add constraint auctions_display_view_check
  check (display_view in ('live', 'squads'));

create or replace function public.auction_show_squads(p_auction uuid, p_show boolean)
returns text
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  v text := case when p_show then 'squads' else 'live' end;
begin
  perform public.require_permission('run_auction');
  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;
  if p_show and a.current_lot_id is not null
     and exists (select 1 from public.auction_lots where id = a.current_lot_id and status = 'live') then
    raise exception 'KPL_RULE: finish the current player first, then show the squads';
  end if;
  if a.display_view is distinct from v then
    perform public.kpl_enter_internal();
    update public.auctions set display_view = v where id = a.id;
  end if;
  return v;
end $$;

revoke all on function public.auction_show_squads(uuid, boolean) from public, anon;
grant execute on function public.auction_show_squads(uuid, boolean) to authenticated;

-- A player going live puts the big screen back on the auction.
create or replace function public.auction_lot_live_display()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'live' and old.status is distinct from 'live' then
    perform public.kpl_enter_internal();
    update public.auctions set display_view = 'live'
     where id = new.auction_id and display_view <> 'live';
  end if;
  return null;
end $$;

revoke all on function public.auction_lot_live_display() from public, anon, authenticated;

drop trigger if exists auction_lots_live_display on public.auction_lots;
create trigger auction_lots_live_display
  after update of status on public.auction_lots
  for each row execute function public.auction_lot_live_display();

-- Every active team with the players it has so far, in the order they joined.
-- Same access as get_auction_state: staff who run, report on or prepare the
-- auction. The purse figures are the ones the control room already shows.
create or replace function public.get_auction_squads(p_auction uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_permission('run_auction') or public.has_permission('view_auction_reports')
          or public.has_permission('manage_pool')) then
    raise exception 'KPL_FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.auctions where id = p_auction) then
    raise exception 'KPL_NOT_FOUND: auction';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'short_name', t.short_name, 'logo_path', t.logo_path,
        'primary_color', t.primary_color, 'secondary_color', t.secondary_color,
        'purse_remaining', t.initial_purse - t.purse_spent,
        'squad_limit', public.team_squad_limit(t),
        'players', coalesce((
          select jsonb_agg(jsonb_build_object(
              'id', p.id, 'full_name', p.full_name, 'photo_path', p.photo_path,
              'playing_role', p.playing_role, 'price', m.price, 'acquisition', m.acquisition,
              'category', c.name, 'category_color', c.color)
              order by m.created_at, p.full_name)
          from public.team_members m
          join public.players p on p.id = m.player_id
          left join public.auction_lots l on l.id = m.lot_id
          left join public.player_categories c on c.id = l.category_id
          where m.team_id = t.id), '[]'::jsonb))
        order by t.sort_order, t.name)
    from public.teams t where t.is_active), '[]'::jsonb);
end $$;

revoke all on function public.get_auction_squads(uuid) from public, anon;
grant execute on function public.get_auction_squads(uuid) to authenticated;
