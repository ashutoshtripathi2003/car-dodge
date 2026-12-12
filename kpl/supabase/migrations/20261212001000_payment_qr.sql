-- KPL 2027: the committee's own payment QR code.
--
-- The organising committee uploads the QR code image from their bank or UPI
-- app in Settings. Registrations are accepted once either that image or a UPI
-- ID is saved. The image lives in the public website media bucket because
-- every visitor to the registration page needs to see it.

alter table public.site_settings
  add column payment_qr_path text
    check (payment_qr_path is null or payment_qr_path ~ '^site/[0-9a-f-]{36}\.(jpg|png|webp)$');

comment on column public.site_settings.payment_qr_path is
  'Payment QR code image in the public-media bucket, shown on the registration form.';

-- Only Super Admins (manage_settings) may change payment details.
create or replace function public.site_settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.kpl_internal() or public.has_permission('manage_settings') then
    return new;
  end if;
  if new.registration_open is distinct from old.registration_open
     or new.registration_deadline is distinct from old.registration_deadline
     or new.registration_prefix is distinct from old.registration_prefix
     or new.registration_fee is distinct from old.registration_fee
     or new.upi_id is distinct from old.upi_id
     or new.upi_payee_name is distinct from old.upi_payee_name
     or new.payment_qr_path is distinct from old.payment_qr_path
     or new.max_teams is distinct from old.max_teams
     or new.min_age is distinct from old.min_age
     or new.max_age is distinct from old.max_age
     or new.require_gender is distinct from old.require_gender
     or new.require_address is distinct from old.require_address
     or new.require_id_document is distinct from old.require_id_document
     or new.publish_auction_results is distinct from old.publish_auction_results
     or new.show_auction_prices is distinct from old.show_auction_prices
     or new.overs_per_innings is distinct from old.overs_per_innings
     or new.points_for_win is distinct from old.points_for_win
     or new.points_for_tie is distinct from old.points_for_tie
     or new.points_for_no_result is distinct from old.points_for_no_result then
    raise exception 'KPL_FORBIDDEN: only a Super Admin can change registration, payment, team, auction visibility or points rules'
      using errcode = '42501';
  end if;
  return new;
end $$;

-- Accept registrations when a QR image or a UPI ID is set.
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
    full_name, flat_number, jersey_name, tshirt_size, photo_path,
    payment_status, payment_utr, payment_amount, payment_proof_path,
    status, source, submission_token, consent_at
  ) values (
    v_name, v_flat, p ->> 'jersey_name', (p ->> 'tshirt_size')::public.tshirt_size, p ->> 'photo_path',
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
