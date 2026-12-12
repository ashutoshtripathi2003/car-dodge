-- KPL 2027 — shuffle queued lots in place.
-- The original version moved the shuffled lots after every other lot, so
-- shuffling one category pushed it to the end of the queue. This version
-- permutes the selected lots among the sequence slots they already occupy.

create or replace function public.auction_shuffle_pool(p_auction uuid, p_category uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('manage_pool');
  perform 1 from public.auctions where id = p_auction for update;
  perform public.kpl_enter_internal();
  with picked as (
    select id, sequence from public.auction_lots
    where auction_id = p_auction and status = 'queued' and (p_category is null or category_id = p_category)
  ),
  slots as (select sequence, row_number() over (order by sequence) as rn from picked),
  shuffled as (select id, row_number() over (order by random()) as rn from picked)
  update public.auction_lots l
     set sequence = slots.sequence
    from shuffled join slots using (rn)
   where l.id = shuffled.id;
  perform public.log_audit('auction.pool_shuffle', 'auctions', p_auction::text,
    jsonb_build_object('category', p_category));
end $$;

revoke all on function public.auction_shuffle_pool(uuid, uuid) from public, anon;
grant execute on function public.auction_shuffle_pool(uuid, uuid) to authenticated;
