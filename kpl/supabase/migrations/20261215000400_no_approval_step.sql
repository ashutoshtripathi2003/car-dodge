-- KPL is a friendly tournament: everyone who registers can play.
-- There is no approve / reject step any more. Every player is recorded as
-- approved and auction-eligible the moment they register (or are added or
-- imported). Archiving a player is the only thing that takes them out of the
-- auction. The payment check stays, but only as a record for the committee:
-- a payment that is waiting or not found no longer blocks anything.

create or replace function public.players_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  prefix text;
  candidate text;
begin
  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.city := nullif(btrim(coalesce(new.city, '')), '');
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.flat_number := public.normalize_flat(new.flat_number);
  new.jersey_name := public.normalize_jersey(new.jersey_name);
  new.payment_utr := nullif(regexp_replace(coalesce(new.payment_utr, ''), '\D', '', 'g'), '');
  if new.payment_status in ('verified', 'rejected') then
    new.payment_verified_by := auth.uid();
    new.payment_verified_at := now();
  end if;
  -- Everyone who registers is in, and ready for the auction.
  new.status := 'approved';
  new.auction_eligible := not coalesce(new.is_archived, false);
  if new.registration_id is null or btrim(new.registration_id) = '' then
    select registration_prefix into prefix from public.site_settings limit 1;
    loop
      candidate := coalesce(prefix, 'KPL27') || '-' || lpad(nextval('public.player_registration_seq')::text, 4, '0');
      exit when not exists (select 1 from public.players where registration_id = candidate);
    end loop;
    new.registration_id := candidate;
  else
    new.registration_id := upper(btrim(new.registration_id));
  end if;
  return new;
end $$;

create or replace function public.players_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.registration_id is distinct from old.registration_id then
    raise exception 'KPL_RULE: the registration ID is permanent and cannot be changed';
  end if;
  if new.submission_token is distinct from old.submission_token or new.created_at is distinct from old.created_at then
    raise exception 'KPL_RULE: submission metadata cannot be changed';
  end if;

  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.flat_number := public.normalize_flat(new.flat_number);
  new.jersey_name := public.normalize_jersey(new.jersey_name);
  new.payment_utr := nullif(regexp_replace(coalesce(new.payment_utr, ''), '\D', '', 'g'), '');

  if new.payment_status is distinct from old.payment_status then
    new.payment_verified_by := auth.uid();
    new.payment_verified_at := now();
  end if;

  -- No review step: a player is always approved, and auction-eligible unless archived.
  new.status := 'approved';
  new.auction_eligible := not new.is_archived;

  if old.auction_eligible and not new.auction_eligible
     and exists (select 1 from public.auction_lots l where l.player_id = old.id and l.status in ('queued', 'live')) then
    raise exception 'KPL_RULE: remove this player from the auction pool before archiving them';
  end if;

  new.updated_at := now();
  return new;
end $$;

-- A payment can be marked not found at any time; it is a note for the committee.
create or replace function public.set_payment_status(
  p_player_ids uuid[],
  p_status public.payment_status,
  p_note text default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  perform public.require_permission('review_players');
  if p_status = 'pending' then
    raise exception 'KPL_VALIDATION: choose verified, rejected or paid offline';
  end if;
  if p_status = 'rejected' and coalesce(btrim(p_note), '') = '' then
    raise exception 'KPL_VALIDATION: write what the issue is';
  end if;
  update public.players
     set payment_status = p_status,
         payment_note = coalesce(nullif(btrim(p_note), ''), payment_note)
   where id = any (p_player_ids) and payment_status is distinct from p_status;
  get diagnostics n = row_count;
  perform public.log_audit('players.payment_' || p_status, 'player', array_to_string(p_player_ids, ','),
    jsonb_build_object('count', n, 'note', p_note));
  return n;
end $$;

-- Everyone already registered is in and ready for the auction.
update public.players
   set status = 'approved'
 where status <> 'approved' or auction_eligible is distinct from (not is_archived);
