-- Registration asks how the player plays: batsman, bowler or all-rounder.
-- The website requires it. The database accepts a missing role so a page
-- loaded before this change can still submit; an admin can set it later.
-- Wicketkeeper stays an admin-only choice.

create or replace function public.submit_registration(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.site_settings;
  existing public.players;
  new_player public.players;
  v_token uuid := (p ->> 'submission_token')::uuid;
  v_name text := btrim(regexp_replace(coalesce(p ->> 'full_name', ''), '\s+', ' ', 'g'));
  v_flat text := public.normalize_flat(p ->> 'flat_number');
  v_utr text := regexp_replace(coalesce(p ->> 'payment_utr', ''), '\D', '', 'g');
  v_mobile text := regexp_replace(coalesce(p ->> 'mobile', ''), '\D', '', 'g');
  v_role text := nullif(btrim(coalesce(p ->> 'playing_role', '')), '');
begin
  select * into s from public.site_settings limit 1;

  -- Idempotent retry of the same submission.
  select * into existing from public.players where submission_token = v_token;
  if existing.id is not null then
    return jsonb_build_object('player_id', existing.id, 'registration_id', existing.registration_id,
                              'created_at', existing.created_at, 'duplicate_submission', true);
  end if;

  if not s.registration_open or (s.registration_deadline is not null and now() > s.registration_deadline) then
    raise exception 'KPL_REGISTRATION_CLOSED';
  end if;
  if s.upi_id is null and s.payment_qr_path is null then
    raise exception 'KPL_PAYMENTS_NOT_SET_UP';
  end if;
  if length(v_mobile) = 12 and v_mobile like '91%' then v_mobile := substr(v_mobile, 3);
  elsif length(v_mobile) = 11 and v_mobile like '0%' then v_mobile := substr(v_mobile, 2);
  end if;
  if v_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'KPL_VALIDATION: enter a 10-digit mobile number';
  end if;
  if v_role is not null and v_role not in ('batsman', 'bowler', 'all_rounder') then
    raise exception 'KPL_VALIDATION: choose batsman, bowler or all-rounder';
  end if;
  if v_utr !~ '^[0-9]{12}$' then
    raise exception 'KPL_VALIDATION: enter the 12-digit UPI reference number';
  end if;
  if exists (select 1 from public.players where lower(full_name) = lower(v_name) and flat_number = v_flat) then
    raise exception 'KPL_DUPLICATE_PLAYER';
  end if;
  if exists (select 1 from public.players where payment_utr = v_utr) then
    raise exception 'KPL_DUPLICATE_UTR';
  end if;

  insert into public.players (
    full_name, flat_number, mobile, playing_role, jersey_name, tshirt_size, photo_path,
    payment_status, payment_utr, payment_amount, payment_proof_path,
    status, source, submission_token, consent_at
  ) values (
    v_name, v_flat, v_mobile, v_role::public.playing_role, p ->> 'jersey_name', (p ->> 'tshirt_size')::public.tshirt_size, p ->> 'photo_path',
    'pending', v_utr, s.registration_fee, nullif(p ->> 'payment_proof_path', ''),
    'submitted', 'web', v_token, now()
  ) returning * into new_player;

  return jsonb_build_object('player_id', new_player.id, 'registration_id', new_player.registration_id,
                            'created_at', new_player.created_at, 'duplicate_submission', false);
exception
  when unique_violation then
    -- Two simultaneous submissions raced past the checks above.
    if sqlerrm like '%payment_utr%' then raise exception 'KPL_DUPLICATE_UTR';
    elsif sqlerrm like '%submission_token%' then raise exception 'KPL_DUPLICATE_SUBMISSION';
    else raise exception 'KPL_DUPLICATE_PLAYER';
    end if;
end $$;
