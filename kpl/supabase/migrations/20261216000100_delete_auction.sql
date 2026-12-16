-- Delete an auction completely, for Super Admins only.
--
-- The normal delete only works for an auction that has not started and has an
-- empty pool. This one is for test runs and mistakes: it also works after the
-- auction has started, as long as it is not live right now.
--
-- It undoes everything the auction did, so nothing points at a missing record:
--   * players bought in this auction leave their squads and are free again
--   * each team gets back the money it spent and its squad count drops
--   * a captain who came from this auction is cleared
--   * bids, the pool and the auction log are removed
-- Players themselves are never deleted, and squad members added by hand
-- (not bought in this auction) are untouched.
--
-- The caller must type the auction's name to confirm.

create or replace function public.auction_delete(p_auction uuid, p_confirm_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.auctions;
  v_lots integer;
  v_bids integer;
  v_sold integer;
begin
  if not public.has_permission('manage_settings') then
    raise exception 'KPL_FORBIDDEN: only a Super Admin can delete an auction' using errcode = '42501';
  end if;

  select * into a from public.auctions where id = p_auction for update;
  if not found then raise exception 'KPL_NOT_FOUND: auction'; end if;

  if lower(btrim(coalesce(p_confirm_name, ''))) <> lower(btrim(a.name)) then
    raise exception 'KPL_VALIDATION: type the auction name exactly to confirm';
  end if;
  if a.status = 'live' then
    raise exception 'KPL_RULE: this auction is live. Pause it first, then delete it';
  end if;

  perform public.kpl_enter_internal();

  -- Players this auction put into squads.
  create temporary table _gone on commit drop as
    select tm.id, tm.team_id, tm.player_id, tm.price
      from public.team_members tm
      join public.auction_lots l on l.id = tm.lot_id
     where l.auction_id = a.id;
  select count(*) into v_sold from _gone;

  update public.teams t
     set captain_player_id = null
   where t.captain_player_id in (select player_id from _gone);

  update public.teams t
     set purse_spent = greatest(0, t.purse_spent - g.spent),
         players_bought = greatest(0, t.players_bought - g.n)
    from (select team_id, sum(price) as spent, count(*) as n from _gone group by team_id) g
   where g.team_id = t.id;

  delete from public.team_members where id in (select id from _gone);

  update public.auctions set current_lot_id = null where id = a.id;
  delete from public.bids where auction_id = a.id;
  get diagnostics v_bids = row_count;
  delete from public.auction_lots where auction_id = a.id;
  get diagnostics v_lots = row_count;
  delete from public.auctions where id = a.id;  -- the auction log goes with it

  perform public.log_audit('auction.deleted', 'auctions', a.id::text,
    jsonb_build_object('name', a.name, 'status', a.status, 'players_in_pool', v_lots,
                       'bids', v_bids, 'players_released', v_sold));

  return jsonb_build_object('name', a.name, 'players_in_pool', v_lots, 'bids', v_bids, 'players_released', v_sold);
end;
$$;

revoke all on function public.auction_delete(uuid, text) from public, anon;
grant execute on function public.auction_delete(uuid, text) to authenticated;
