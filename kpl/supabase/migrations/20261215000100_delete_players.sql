-- Permanent deletion of player records, for Super Admins only.
--
-- Archiving stays the normal way to remove a player: it can be undone. This
-- function is for records that should not exist at all (test entries,
-- duplicates, a player who asked to be removed).
--
-- A player who is on a team or in any auction pool is refused, so squads,
-- purses and auction history never point at a missing player. Remove them from
-- the auction first.
--
-- Returns the stored file paths of the deleted players so the server can delete
-- the files (photo, action photo, payment screenshot, documents) from storage.

create or replace function public.delete_players(p_player_ids uuid[])
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_blocked text[];
  v_files jsonb;
  v_names text[];
  v_count integer;
begin
  if not public.has_permission('manage_settings') then
    raise exception 'KPL_FORBIDDEN' using errcode = '42501';
  end if;
  if p_player_ids is null or cardinality(p_player_ids) = 0 then
    raise exception 'KPL_NO_PLAYERS: select at least one player';
  end if;
  if cardinality(p_player_ids) > 500 then
    raise exception 'KPL_TOO_MANY: delete at most 500 players at a time';
  end if;

  select array_agg(p.full_name order by p.full_name) into v_blocked
    from public.players p
   where p.id = any (p_player_ids)
     and (exists (select 1 from public.team_members tm where tm.player_id = p.id)
          or exists (select 1 from public.auction_lots l where l.player_id = p.id));
  if v_blocked is not null then
    raise exception 'KPL_PLAYER_IN_AUCTION: % % on a team or in an auction, so cannot be deleted. Remove them from the auction first, or archive them instead.',
      array_to_string(v_blocked, ', '), case when cardinality(v_blocked) = 1 then 'is' else 'are' end;
  end if;

  select coalesce(jsonb_agg(f), '[]'::jsonb) into v_files from (
    select 'player-photos' as bucket, photo_path as path from public.players where id = any (p_player_ids) and photo_path is not null
    union all
    select 'player-photos', action_photo_path from public.players where id = any (p_player_ids) and action_photo_path is not null
    union all
    select 'player-documents', payment_proof_path from public.players where id = any (p_player_ids) and payment_proof_path is not null
    union all
    select 'player-documents', file_path from public.player_documents where player_id = any (p_player_ids)
  ) f;

  update public.teams set captain_player_id = null where captain_player_id = any (p_player_ids);

  with gone as (
    delete from public.players where id = any (p_player_ids) returning registration_id, full_name
  )
  select count(*), array_agg(registration_id || ' ' || full_name) into v_count, v_names from gone;

  perform public.log_audit('players.deleted', 'players', null,
    jsonb_build_object('count', v_count, 'players', to_jsonb(coalesce(v_names, '{}'::text[]))));

  return jsonb_build_object('deleted', v_count, 'files', v_files);
end;
$$;

revoke all on function public.delete_players(uuid[]) from public, anon;
grant execute on function public.delete_players(uuid[]) to authenticated;
