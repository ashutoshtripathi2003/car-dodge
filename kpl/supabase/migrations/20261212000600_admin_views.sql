-- Admin read model for the player database: one row per player with age and
-- auction outcome. security_invoker makes the caller's RLS apply, so only
-- administrators with view_players see any rows.
create view public.admin_players
with (security_invoker = true) as
select p.*,
       public.player_age(p.date_of_birth) as age,
       lot.status as lot_status,
       lot.base_price as lot_base_price,
       c.name as category_name,
       tm.team_id,
       t.name as team_name,
       t.short_name as team_short_name,
       tm.price as team_price,
       tm.acquisition,
       case
         when tm.id is not null then 'sold'
         when lot.status is not null then lot.status::text
         when p.auction_eligible then 'eligible'
         else 'not_in_pool'
       end as auction_status
from public.players p
left join lateral (
  select l.* from public.auction_lots l where l.player_id = p.id order by l.created_at desc limit 1
) lot on true
left join public.player_categories c on c.id = lot.category_id
left join public.team_members tm on tm.player_id = p.id
left join public.teams t on t.id = tm.team_id;

revoke all on public.admin_players from anon, public;
grant select on public.admin_players to authenticated;
