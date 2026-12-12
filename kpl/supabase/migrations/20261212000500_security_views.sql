-- KPL 2027 — Row Level Security, privileges, public views, storage, realtime
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Public (curated) views. They run with the owner's rights and expose only
-- safe columns. Base tables stay closed to the public.
-- ---------------------------------------------------------------------------
create view public.public_teams as
select t.id, t.name, t.short_name, t.slug, t.logo_path, t.primary_color, t.secondary_color,
       t.owner_name, t.description, t.captain_player_id, t.sort_order,
       t.players_bought as squad_size,
       case when s.show_auction_prices then t.initial_purse end as initial_purse,
       case when s.show_auction_prices then t.purse_spent end as purse_spent
from public.teams t cross join public.site_settings s
where t.is_active;

create view public.public_squads as
select tm.team_id, p.id as player_id, p.full_name, p.playing_role, p.batting_style, p.bowling_style,
       p.photo_path, (t.captain_player_id = p.id) as is_captain, tm.acquisition,
       case when s.show_auction_prices then tm.price end as price,
       c.name as category
from public.team_members tm
join public.players p on p.id = tm.player_id
join public.teams t on t.id = tm.team_id and t.is_active
left join public.auction_lots l on l.id = tm.lot_id
left join public.player_categories c on c.id = l.category_id
cross join public.site_settings s;

create view public.public_fixtures as
select f.id, f.match_number, f.stage, f.starts_at, f.venue, f.status, f.notes,
       f.team_a_id, coalesce(ta.name, f.team_a_label, 'TBD') as team_a_name, ta.short_name as team_a_short,
       ta.logo_path as team_a_logo, ta.primary_color as team_a_color, ta.slug as team_a_slug,
       f.team_b_id, coalesce(tb.name, f.team_b_label, 'TBD') as team_b_name, tb.short_name as team_b_short,
       tb.logo_path as team_b_logo, tb.primary_color as team_b_color, tb.slug as team_b_slug,
       r.result_type, r.winner_team_id, w.name as winner_name,
       r.team_a_runs, r.team_a_wickets, r.team_a_overs, r.team_b_runs, r.team_b_wickets, r.team_b_overs,
       r.summary, r.player_of_match_name, r.highlights, r.highlights_url,
       (r.fixture_id is not null) as has_result
from public.fixtures f
left join public.teams ta on ta.id = f.team_a_id
left join public.teams tb on tb.id = f.team_b_id
left join public.match_results r on r.fixture_id = f.id
left join public.teams w on w.id = r.winner_team_id;

create view public.public_points_table as
with s as (select * from public.site_settings limit 1),
games as (
  select r.result_type, r.winner_team_id, f.team_a_id as team_id,
         r.team_a_runs as runs_for, r.team_a_wickets as wkts_for, r.team_a_overs as overs_for,
         r.team_b_runs as runs_against, r.team_b_wickets as wkts_against, r.team_b_overs as overs_against
  from public.fixtures f join public.match_results r on r.fixture_id = f.id
  where f.status = 'completed' and f.team_a_id is not null and f.team_b_id is not null
  union all
  select r.result_type, r.winner_team_id, f.team_b_id,
         r.team_b_runs, r.team_b_wickets, r.team_b_overs,
         r.team_a_runs, r.team_a_wickets, r.team_a_overs
  from public.fixtures f join public.match_results r on r.fixture_id = f.id
  where f.status = 'completed' and f.team_a_id is not null and f.team_b_id is not null
),
agg as (
  select t.id as team_id,
         count(g.team_id) as played,
         count(*) filter (where g.result_type = 'normal' and g.winner_team_id = t.id) as won,
         count(*) filter (where g.result_type = 'normal' and g.winner_team_id <> t.id) as lost,
         count(*) filter (where g.result_type = 'tie') as tied,
         count(*) filter (where g.result_type = 'no_result') as no_result,
         sum(g.runs_for) filter (where g.result_type <> 'no_result') as runs_for,
         sum(case when g.wkts_for = 10 then (select overs_per_innings from s) * 6 else public.overs_to_balls(g.overs_for) end)
           filter (where g.result_type <> 'no_result') as balls_faced,
         sum(g.runs_against) filter (where g.result_type <> 'no_result') as runs_against,
         sum(case when g.wkts_against = 10 then (select overs_per_innings from s) * 6 else public.overs_to_balls(g.overs_against) end)
           filter (where g.result_type <> 'no_result') as balls_bowled
  from public.teams t left join games g on g.team_id = t.id
  where t.is_active
  group by t.id
)
select t.id as team_id, t.name, t.short_name, t.slug, t.logo_path, t.primary_color,
       a.played::integer, a.won::integer, a.lost::integer, a.tied::integer, a.no_result::integer,
       (a.won * s.points_for_win + a.tied * s.points_for_tie + a.no_result * s.points_for_no_result)::integer as points,
       round(case when coalesce(a.balls_faced, 0) = 0 or coalesce(a.balls_bowled, 0) = 0 then 0
                  else (a.runs_for::numeric / (a.balls_faced / 6.0)) - (a.runs_against::numeric / (a.balls_bowled / 6.0)) end, 3)
         as net_run_rate
from agg a join public.teams t on t.id = a.team_id cross join s
order by points desc, net_run_rate desc, t.name;

create view public.public_auction_results as
select l.id as lot_id, l.auction_id, au.name as auction_name, l.status, p.full_name, p.playing_role,
       p.photo_path, c.name as category, t.name as team_name, t.slug as team_slug, t.primary_color as team_color,
       case when s.show_auction_prices then l.sold_price end as sold_price,
       case when s.show_auction_prices then l.base_price end as base_price,
       l.sold_at
from public.auction_lots l
join public.auctions au on au.id = l.auction_id
join public.players p on p.id = l.player_id
left join public.player_categories c on c.id = l.category_id
left join public.teams t on t.id = l.sold_team_id
cross join public.site_settings s
where s.publish_auction_results and l.status in ('sold', 'unsold');

create view public.public_live_auction as
select au.id as auction_id, au.name as auction_name, au.status, au.timer_ends_at,
       p.full_name, p.playing_role, p.batting_style, p.bowling_style, p.photo_path, c.name as category,
       l.base_price, l.current_bid, t.name as leading_team, t.primary_color as leading_color, l.bid_count
from public.auctions au
cross join public.site_settings s
left join public.auction_lots l on l.id = au.current_lot_id
left join public.players p on p.id = l.player_id
left join public.player_categories c on c.id = l.category_id
left join public.teams t on t.id = l.current_team_id
where s.publish_auction_results and au.status in ('live', 'paused');

create or replace function public.public_stats()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'registrations', (select count(*) from public.players where not is_archived),
    'approved', (select count(*) from public.players where status = 'approved' and not is_archived),
    'teams', (select count(*) from public.teams where is_active),
    'matches', (select count(*) from public.fixtures),
    'completed_matches', (select count(*) from public.fixtures where status = 'completed')
  )
$$;

-- Dashboard aggregate (admins only).
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
    'roles', (select coalesce(jsonb_object_agg(playing_role, n), '{}'::jsonb) from (
        select playing_role, count(*) as n from public.players where not is_archived group by playing_role) r),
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
end $$;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
alter table public.admin_profiles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.platform_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.rate_limits enable row level security;
alter table public.site_settings enable row level security;
alter table public.players enable row level security;
alter table public.player_status_history enable row level security;
alter table public.player_documents enable row level security;
alter table public.player_notes enable row level security;
alter table public.import_batches enable row level security;
alter table public.auction_settings enable row level security;
alter table public.teams enable row level security;
alter table public.team_contacts enable row level security;
alter table public.team_members enable row level security;
alter table public.player_categories enable row level security;
alter table public.auctions enable row level security;
alter table public.auction_lots enable row level security;
alter table public.bids enable row level security;
alter table public.auction_events enable row level security;
alter table public.fixtures enable row level security;
alter table public.match_results enable row level security;
alter table public.announcements enable row level security;
alter table public.site_pages enable row level security;
alter table public.faqs enable row level security;
alter table public.sponsors enable row level security;
alter table public.gallery_albums enable row level security;
alter table public.gallery_items enable row level security;
alter table public.contact_messages enable row level security;

-- ---------------------------------------------------------------------------
-- Privileges: start from nothing, then grant deliberately.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Public read-only surface.
grant select on public.public_teams, public.public_squads, public.public_fixtures, public.public_points_table,
  public.public_auction_results, public.public_live_auction to anon, authenticated;
grant select on public.site_settings, public.auction_settings, public.fixtures, public.match_results,
  public.announcements, public.site_pages, public.faqs, public.sponsors, public.gallery_albums,
  public.gallery_items to anon;

-- Signed-in administrators (rows are filtered by RLS below).
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.rate_limits from authenticated;
revoke insert, update, delete on public.audit_logs, public.role_permissions, public.player_status_history,
  public.bids, public.auction_events, public.team_members, public.import_batches from authenticated;
grant usage on all sequences in schema public to authenticated;

-- Functions safe for anyone (used by policies, checks and views).
grant execute on function public.has_permission(public.app_permission), public.is_admin(), public.admin_session_ok(),
  public.jwt_claims(), public.kpl_internal(), public.player_age(date), public.valid_overs(numeric),
  public.overs_to_balls(numeric), public.public_stats(), public.touch_updated_at() to anon, authenticated;

-- Administrator RPCs (each re-checks permissions internally).
grant execute on function
  public.my_permissions(), public.log_audit(text, text, text, jsonb), public.admin_dashboard_stats(),
  public.set_players_status(uuid[], public.registration_status, text), public.set_players_eligibility(uuid[], boolean),
  public.import_players(text, jsonb, public.registration_status, boolean, boolean),
  public.bid_increment(bigint),
  public.auction_add_to_pool(uuid, uuid[], uuid, bigint), public.auction_remove_from_pool(uuid),
  public.auction_reorder_pool(uuid, uuid[]), public.auction_shuffle_pool(uuid, uuid),
  public.auction_start(uuid), public.auction_pause(uuid), public.auction_resume(uuid), public.auction_end(uuid),
  public.auction_open_lot(uuid), public.auction_next_lot(uuid), public.auction_previous_lot(uuid),
  public.auction_place_bid(uuid, uuid, bigint, bigint), public.auction_cancel_last_bid(uuid, text),
  public.auction_confirm_sale(uuid, bigint, uuid), public.auction_mark_unsold(uuid),
  public.auction_withdraw_lot(uuid, text), public.auction_reauction_lot(uuid, bigint),
  public.auction_reset_timer(uuid), public.auction_reverse_sale(uuid, text),
  public.team_assign_player(uuid, uuid, bigint, public.acquisition_type), public.team_release_player(uuid),
  public.get_auction_state(uuid)
to authenticated;

-- Server-only routines.
grant execute on function public.submit_registration(jsonb), public.check_registration_status(text, text, date),
  public.hit_rate_limit(text, integer, integer), public.log_audit_as(uuid, text, text, text, jsonb, text)
to service_role;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
-- Administration
create policy admin_profiles_select on public.admin_profiles for select to authenticated
  using (id = auth.uid() or public.has_permission('manage_admins'));
create policy admin_profiles_update on public.admin_profiles for update to authenticated
  using (public.has_permission('manage_admins')) with check (public.has_permission('manage_admins'));
create policy admin_profiles_delete on public.admin_profiles for delete to authenticated
  using (public.has_permission('manage_admins') and id <> auth.uid());

create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

create policy platform_settings_select on public.platform_settings for select to authenticated using (public.is_admin());
create policy platform_settings_update on public.platform_settings for update to authenticated
  using (public.has_permission('manage_settings')) with check (public.has_permission('manage_settings'));

create policy audit_logs_select on public.audit_logs for select to authenticated using (public.has_permission('view_audit'));

create policy site_settings_select on public.site_settings for select to anon, authenticated using (true);
create policy site_settings_update on public.site_settings for update to authenticated
  using (public.has_permission('manage_settings') or public.has_permission('manage_content'))
  with check (public.has_permission('manage_settings') or public.has_permission('manage_content'));

create policy auction_settings_select on public.auction_settings for select to anon, authenticated using (true);
create policy auction_settings_update on public.auction_settings for update to authenticated
  using (public.has_permission('manage_settings')) with check (public.has_permission('manage_settings'));

-- Players
create policy players_select on public.players for select to authenticated using (public.has_permission('view_players'));
create policy players_insert on public.players for insert to authenticated with check (public.has_permission('review_players'));
create policy players_update on public.players for update to authenticated
  using (public.has_permission('review_players')) with check (public.has_permission('review_players'));

create policy player_status_history_select on public.player_status_history for select to authenticated
  using (public.has_permission('view_players'));

create policy player_documents_select on public.player_documents for select to authenticated
  using (public.has_permission('view_players'));
create policy player_documents_insert on public.player_documents for insert to authenticated
  with check (public.has_permission('review_players'));
create policy player_documents_delete on public.player_documents for delete to authenticated
  using (public.has_permission('review_players'));

create policy player_notes_select on public.player_notes for select to authenticated using (public.has_permission('view_players'));
create policy player_notes_insert on public.player_notes for insert to authenticated
  with check (public.has_permission('review_players') and author_id = auth.uid());

create policy import_batches_select on public.import_batches for select to authenticated
  using (public.has_permission('review_players'));

-- Teams & auction
create policy teams_select on public.teams for select to authenticated using (public.is_admin());
create policy teams_insert on public.teams for insert to authenticated with check (public.has_permission('manage_teams'));
create policy teams_update on public.teams for update to authenticated
  using (public.has_permission('manage_teams')) with check (public.has_permission('manage_teams'));
create policy teams_delete on public.teams for delete to authenticated using (public.has_permission('manage_teams'));

create policy team_contacts_all on public.team_contacts for all to authenticated
  using (public.has_permission('manage_teams')) with check (public.has_permission('manage_teams'));

create policy team_members_select on public.team_members for select to authenticated using (public.is_admin());

create policy player_categories_select on public.player_categories for select to authenticated using (public.is_admin());
create policy player_categories_write on public.player_categories for all to authenticated
  using (public.has_permission('manage_pool')) with check (public.has_permission('manage_pool'));

create policy auctions_select on public.auctions for select to authenticated using (public.is_admin());
create policy auctions_insert on public.auctions for insert to authenticated with check (public.has_permission('manage_pool'));
create policy auctions_update on public.auctions for update to authenticated
  using (public.has_permission('manage_pool')) with check (public.has_permission('manage_pool'));
create policy auctions_delete on public.auctions for delete to authenticated
  using (public.has_permission('manage_pool') and status = 'scheduled');

create policy auction_lots_select on public.auction_lots for select to authenticated using (public.is_admin());
create policy auction_lots_update on public.auction_lots for update to authenticated
  using (public.has_permission('manage_pool')) with check (public.has_permission('manage_pool'));

create policy bids_select on public.bids for select to authenticated
  using (public.has_permission('run_auction') or public.has_permission('view_auction_reports') or public.has_permission('manage_pool'));
create policy auction_events_select on public.auction_events for select to authenticated
  using (public.has_permission('run_auction') or public.has_permission('view_auction_reports') or public.has_permission('manage_pool'));

-- Tournament & content: public read, content admins write.
create policy fixtures_read on public.fixtures for select to anon, authenticated using (true);
create policy fixtures_write on public.fixtures for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy match_results_read on public.match_results for select to anon, authenticated using (true);
create policy match_results_write on public.match_results for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy announcements_read on public.announcements for select to anon, authenticated
  using ((is_published and published_at <= now()) or public.has_permission('manage_content'));
create policy announcements_write on public.announcements for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy site_pages_read on public.site_pages for select to anon, authenticated using (true);
create policy site_pages_write on public.site_pages for update to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy faqs_read on public.faqs for select to anon, authenticated
  using (is_published or public.has_permission('manage_content'));
create policy faqs_write on public.faqs for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy sponsors_read on public.sponsors for select to anon, authenticated
  using (is_active or public.has_permission('manage_content'));
create policy sponsors_write on public.sponsors for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy gallery_albums_read on public.gallery_albums for select to anon, authenticated
  using (is_published or public.has_permission('manage_content'));
create policy gallery_albums_write on public.gallery_albums for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy gallery_items_read on public.gallery_items for select to anon, authenticated
  using (exists (select 1 from public.gallery_albums a where a.id = album_id and a.is_published)
         or public.has_permission('manage_content'));
create policy gallery_items_write on public.gallery_items for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

create policy contact_messages_admin on public.contact_messages for all to authenticated
  using (public.has_permission('manage_content')) with check (public.has_permission('manage_content'));

-- ---------------------------------------------------------------------------
-- Storage buckets & policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('player-photos', 'player-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('player-documents', 'player-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('public-media', 'public-media', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/gif', 'video/mp4'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "kpl player files: admins read" on storage.objects for select to authenticated
  using (bucket_id in ('player-photos', 'player-documents') and public.has_permission('view_players'));
create policy "kpl player files: reviewers upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('player-photos', 'player-documents') and public.has_permission('review_players'));
create policy "kpl player files: reviewers update" on storage.objects for update to authenticated
  using (bucket_id in ('player-photos', 'player-documents') and public.has_permission('review_players'));
create policy "kpl player files: reviewers delete" on storage.objects for delete to authenticated
  using (bucket_id in ('player-photos', 'player-documents') and public.has_permission('review_players'));

create policy "kpl public media: read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'public-media');
create policy "kpl public media: staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (public.has_permission('manage_content')
    or public.has_permission('manage_teams') or public.has_permission('manage_settings')));
create policy "kpl public media: staff update" on storage.objects for update to authenticated
  using (bucket_id = 'public-media' and (public.has_permission('manage_content')
    or public.has_permission('manage_teams') or public.has_permission('manage_settings')));
create policy "kpl public media: staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and (public.has_permission('manage_content')
    or public.has_permission('manage_teams') or public.has_permission('manage_settings')));

-- ---------------------------------------------------------------------------
-- Realtime (auction room)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.auctions, public.auction_lots, public.bids,
      public.auction_events, public.teams;
  end if;
end $$;
