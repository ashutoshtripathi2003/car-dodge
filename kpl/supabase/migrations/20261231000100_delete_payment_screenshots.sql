-- Delete payment screenshots once the payment has been checked.
--
-- The screenshot is only needed while the committee checks the payment. After
-- it is marked received (verified) or paid offline, a Super Admin can delete
-- it so the private file is not kept longer than needed. The UPI reference
-- number and the payment status stay on the player's record.
--
-- Returns the stored file paths so the server can delete the files from
-- storage.

create or replace function public.delete_payment_screenshots(p_player_ids uuid[])
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_files jsonb;
  v_names text[];
  v_count integer;
  v_unchecked integer;
begin
  if not public.has_permission('manage_settings') then
    raise exception 'KPL_FORBIDDEN' using errcode = '42501';
  end if;
  if p_player_ids is null or cardinality(p_player_ids) = 0 then
    raise exception 'KPL_NO_PLAYERS: select at least one player';
  end if;
  if cardinality(p_player_ids) > 500 then
    raise exception 'KPL_TOO_MANY: at most 500 players at a time';
  end if;

  select count(*) into v_unchecked
    from public.players
   where id = any (p_player_ids)
     and payment_proof_path is not null
     and payment_status not in ('verified', 'offline');
  if v_unchecked > 0 then
    raise exception 'KPL_RULE: % screenshot% belong to payments not marked received yet. Check the payment first, then delete the screenshot.',
      v_unchecked, case when v_unchecked = 1 then '' else 's' end;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bucket', 'player-documents', 'path', payment_proof_path)), '[]'::jsonb)
    into v_files
    from public.players
   where id = any (p_player_ids) and payment_proof_path is not null;

  with cleared as (
    update public.players
       set payment_proof_path = null
     where id = any (p_player_ids) and payment_proof_path is not null
    returning registration_id, full_name
  )
  select count(*), array_agg(registration_id || ' ' || full_name) into v_count, v_names from cleared;

  if v_count > 0 then
    perform public.log_audit('players.payment_screenshot_deleted', 'players', null,
      jsonb_build_object('count', v_count, 'players', to_jsonb(coalesce(v_names, '{}'::text[]))));
  end if;

  return jsonb_build_object('deleted', v_count, 'files', v_files);
end;
$$;

revoke all on function public.delete_payment_screenshots(uuid[]) from public, anon;
grant execute on function public.delete_payment_screenshots(uuid[]) to authenticated;
