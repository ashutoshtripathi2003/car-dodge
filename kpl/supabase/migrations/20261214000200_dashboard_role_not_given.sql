-- KPL 2027: the admin dashboard failed to load ("field name must not be
-- null") once any player registered without a playing role, which the short
-- registration form allows. Players without a role are now counted under
-- "not_given".

CREATE OR REPLACE FUNCTION public.admin_dashboard_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'KPL_FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'players', (select jsonb_build_object(
        'total', count(*) filter (where not is_archived),
        'submitted', count(*) filter (where status = 'submitted' and not is_archived),
        'under_review', count(*) filter (where status = 'under_review' and not is_archived),
        'approved', count(*) filter (where status = 'approved' and not is_archived),
        'rejected', count(*) filter (where status = 'rejected' and not is_archived),
        'incomplete', count(*) filter (where status = 'incomplete' and not is_archived),
        'eligible', count(*) filter (where auction_eligible),
        'archived', count(*) filter (where is_archived),
        'last_7_days', count(*) filter (where created_at > now() - interval '7 days'))
      from public.players),
    'roles', (select coalesce(jsonb_object_agg(role_key, n), '{}'::jsonb) from (
        select coalesce(playing_role::text, 'not_given') as role_key, count(*) as n
        from public.players where not is_archived group by 1) r),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', n) order by d), '[]'::jsonb) from (
        select date_trunc('day', created_at at time zone 'Asia/Kolkata')::date as d, count(*) as n
        from public.players where created_at > now() - interval '30 days' group by 1) x),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', name, 'short_name', short_name, 'color', primary_color, 'initial_purse', initial_purse,
        'spent', purse_spent, 'players', players_bought) order by sort_order, name), '[]'::jsonb)
      from public.teams where is_active),
    'lots', (select jsonb_build_object(
        'total', count(*),
        'queued', count(*) filter (where status = 'queued'),
        'sold', count(*) filter (where status = 'sold'),
        'unsold', count(*) filter (where status = 'unsold'),
        'withdrawn', count(*) filter (where status = 'withdrawn'),
        'spent', coalesce(sum(sold_price), 0))
      from public.auction_lots),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'color', c.color,
        'count', (select count(*) from public.auction_lots l where l.category_id = c.id))
        order by c.sort_order), '[]'::jsonb) from public.player_categories c),
    'running_auction', (select to_jsonb(a) from public.auctions a where status in ('live', 'paused') limit 1)
  );
end $function$;
