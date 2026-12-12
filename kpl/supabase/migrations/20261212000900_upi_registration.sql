-- Short registration form with UPI payment.
--
-- Players now give only: full name, flat number, the name to print on their
-- jersey, T-shirt size and a photo. They pay the registration fee by UPI and
-- enter the 12-digit UPI reference number (UTR). A UTR can be used only once.
-- Payments stay "pending" until an administrator verifies them (one by one or
-- by matching a bank statement), and a player cannot be approved before that.
--
-- Also caps the number of active teams (4 for KPL 2027).

-- ---------------------------------------------------------------------------
-- Player fields
-- ---------------------------------------------------------------------------
create type public.tshirt_size as enum ('XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL');
create type public.payment_status as enum ('pending', 'verified', 'rejected', 'offline');

alter table public.players
  add column flat_number text check (flat_number is null or flat_number ~ '^[A-Z0-9][A-Z0-9 /.-]{0,19}$'),
  add column jersey_name text check (jersey_name is null or jersey_name ~ '^[A-Z][A-Z .''-]{0,14}$'),
  add column tshirt_size public.tshirt_size,
  add column payment_status public.payment_status not null default 'offline',
  add column payment_utr text check (payment_utr is null or payment_utr ~ '^[0-9]{12}$'),
  add column payment_amount integer check (payment_amount is null or payment_amount >= 0),
  add column payment_proof_path text,
  add column payment_note text check (payment_note is null or char_length(payment_note) <= 500),
  add column payment_verified_by uuid references auth.users (id) on delete set null,
  add column payment_verified_at timestamptz;

create unique index players_payment_utr_key on public.players (payment_utr) where payment_utr is not null;
create index players_payment_status_idx on public.players (payment_status) where not is_archived;

-- Fields the old long form required are now optional (admins may still fill them in).
alter table public.players
  alter column date_of_birth drop not null,
  alter column mobile drop not null,
  alter column city drop not null,
  alter column playing_role drop not null,
  alter column batting_style drop not null,
  alter column bowling_style drop not null;

-- Name + flat identifies a player now; phone and email are no longer collected.
drop index if exists public.players_mobile_key;
drop index if exists public.players_email_key;
create unique index players_name_flat_key on public.players (lower(full_name), flat_number) where flat_number is not null;
create index players_flat_idx on public.players (flat_number);

create or replace function public.normalize_flat(v text)
returns text language sql immutable as $$
  select nullif(upper(btrim(regexp_replace(coalesce(v, ''), '\s+', ' ', 'g'))), '')
$$;
create or replace function public.normalize_jersey(v text)
returns text language sql immutable as $$
  select nullif(upper(btrim(regexp_replace(coalesce(v, ''), '\s+', ' ', 'g'))), '')
$$;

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
  if new.status = 'approved' and new.payment_status not in ('verified', 'offline') then
    raise exception 'KPL_RULE: verify this player''s payment before approving them';
  end if;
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

  if new.status = 'approved' and new.payment_status not in ('verified', 'offline')
     and (old.status <> 'approved' or new.payment_status is distinct from old.payment_status) then
    raise exception 'KPL_RULE: verify this player''s payment before approving them';
  end if;

  if new.status is distinct from old.status then
    if exists (select 1 from public.team_members tm where tm.player_id = old.id) and new.status <> 'approved' then
      raise exception 'KPL_RULE: this player is in a team squad; release them before changing the status';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;

  if new.status <> 'approved' or new.is_archived then
    new.auction_eligible := false;
  end if;

  if old.auction_eligible and not new.auction_eligible
     and exists (select 1 from public.auction_lots l where l.player_id = old.id and l.status in ('queued', 'live')) then
    raise exception 'KPL_RULE: remove this player from the auction pool before revoking eligibility';
  end if;

  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Settings: fee, UPI details and number of teams
-- ---------------------------------------------------------------------------
alter table public.site_settings
  add column registration_fee integer not null default 350 check (registration_fee between 1 and 100000),
  add column upi_id text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,200}@[A-Za-z][A-Za-z0-9.-]{1,63}$'),
  add column upi_payee_name text check (upi_payee_name is null or char_length(btrim(upi_payee_name)) between 2 and 60),
  add column max_teams integer not null default 4 check (max_teams between 2 and 20);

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

-- Active teams are capped by site_settings.max_teams.
create or replace function public.teams_enforce_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  cap integer;
  n integer;
begin
  if not new.is_active or (tg_op = 'UPDATE' and old.is_active) then
    return new;
  end if;
  select max_teams into cap from public.site_settings limit 1;
  -- Serialise team creation so two admins cannot both take the last place.
  perform pg_advisory_xact_lock(hashtext('kpl_teams_limit'));
  select count(*) into n from public.teams where is_active and id <> new.id;
  if n >= coalesce(cap, 4) then
    raise exception 'KPL_RULE: the league has % teams. Deactivate or delete a team before adding another', coalesce(cap, 4);
  end if;
  return new;
end $$;
create trigger teams_enforce_limit before insert or update of is_active on public.teams
  for each row execute function public.teams_enforce_limit();

-- ---------------------------------------------------------------------------
-- Public registration (server only, after validation, rate limits and upload checks)
-- ---------------------------------------------------------------------------
drop function if exists public.submit_registration(jsonb);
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
  if s.upi_id is null then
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

-- Status lookup: registration ID + flat number. Reveals only what the player needs.
drop function if exists public.check_registration_status(text, text, date);
create or replace function public.check_registration_status(p_registration_id text, p_flat text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'registration_id', registration_id,
    'full_name', full_name,
    'jersey_name', jersey_name,
    'tshirt_size', tshirt_size,
    'status', status,
    'status_reason', case when status in ('rejected', 'incomplete') then status_reason end,
    'payment_status', payment_status,
    'payment_note', case when payment_status = 'rejected' then payment_note end,
    'submitted_at', created_at,
    'reviewed_at', reviewed_at,
    'auction_eligible', auction_eligible
  )
  from public.players
  where registration_id = upper(btrim(p_registration_id))
    and flat_number = public.normalize_flat(p_flat)
    and not is_archived
$$;

-- ---------------------------------------------------------------------------
-- Payment verification (administrators with review_players)
-- ---------------------------------------------------------------------------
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
    raise exception 'KPL_VALIDATION: give a reason the player will see';
  end if;
  if p_status = 'rejected' and exists (
       select 1 from public.players where id = any (p_player_ids) and status = 'approved') then
    raise exception 'KPL_RULE: change the registration status of approved players before rejecting their payment';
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

-- Bulk status change, with a clear message when unpaid players are selected.
create or replace function public.set_players_status(
  p_player_ids uuid[],
  p_status public.registration_status,
  p_reason text default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  unpaid integer;
begin
  perform public.require_permission('review_players');
  if p_status = 'approved' then
    select count(*) into unpaid from public.players
     where id = any (p_player_ids) and status <> 'approved' and payment_status not in ('verified', 'offline');
    if unpaid > 0 then
      raise exception 'KPL_RULE: % selected player(s) have no verified payment. Verify their payments first', unpaid;
    end if;
  end if;
  update public.players
     set status = p_status,
         status_reason = coalesce(p_reason, status_reason)
   where id = any (p_player_ids) and status is distinct from p_status;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Import (Excel / CSV): the same short set of fields. Imported players are
-- recorded as "paid offline" unless the file gives a UTR.
-- ---------------------------------------------------------------------------
create or replace function public.import_players(
  p_file_name text,
  p_rows jsonb,
  p_status public.registration_status default 'approved',
  p_mark_eligible boolean default false,
  p_update_existing boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  idx integer := 0;
  created integer := 0;
  updated integer := 0;
  skipped integer := 0;
  errs jsonb := '[]'::jsonb;
  match public.players;
  v_reg text;
  v_flat text;
  v_utr text;
  batch_id uuid;
  ids uuid[] := '{}';
  new_id uuid;
begin
  perform public.require_permission('review_players');
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'KPL_VALIDATION: rows must be an array';
  end if;
  if jsonb_array_length(p_rows) > 2000 then
    raise exception 'KPL_VALIDATION: import at most 2000 rows at a time';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    idx := idx + 1;
    v_reg := nullif(upper(btrim(coalesce(r ->> 'registration_id', ''))), '');
    v_flat := public.normalize_flat(r ->> 'flat_number');
    v_utr := nullif(regexp_replace(coalesce(r ->> 'payment_utr', ''), '\D', '', 'g'), '');
    match := null;

    if v_reg is not null then
      select * into match from public.players where registration_id = v_reg;
    end if;
    if match.id is null and v_flat is not null then
      select * into match from public.players
       where lower(full_name) = lower(btrim(regexp_replace(r ->> 'full_name', '\s+', ' ', 'g'))) and flat_number = v_flat
       limit 1;
      if match.id is not null and v_reg is not null and match.registration_id <> v_reg then
        skipped := skipped + 1;
        errs := errs || jsonb_build_object('row', idx, 'error',
          'Matches existing player ' || match.registration_id || ' but the file says ' || v_reg);
        continue;
      end if;
    end if;

    begin
      if match.id is not null then
        if not p_update_existing then
          skipped := skipped + 1;
          errs := errs || jsonb_build_object('row', idx, 'error', 'Already registered as ' || match.registration_id || ' (skipped)');
          ids := ids || match.id;
          continue;
        end if;
        update public.players set
          full_name = coalesce(nullif(r ->> 'full_name', ''), full_name),
          flat_number = coalesce(v_flat, flat_number),
          jersey_name = coalesce(nullif(r ->> 'jersey_name', ''), jersey_name),
          tshirt_size = coalesce(nullif(r ->> 'tshirt_size', '')::public.tshirt_size, tshirt_size),
          playing_role = coalesce(nullif(r ->> 'playing_role', '')::public.playing_role, playing_role)
        where id = match.id;
        updated := updated + 1;
        ids := ids || match.id;
      else
        insert into public.players (registration_id, full_name, flat_number, jersey_name, tshirt_size, playing_role,
                                    payment_status, payment_utr, status, source)
        values (v_reg, r ->> 'full_name', v_flat, nullif(r ->> 'jersey_name', ''),
                nullif(r ->> 'tshirt_size', '')::public.tshirt_size, nullif(r ->> 'playing_role', '')::public.playing_role,
                case when v_utr is null then 'offline' else 'pending' end::public.payment_status, v_utr,
                case when v_utr is not null and p_status = 'approved' then 'submitted' else p_status end, 'import')
        returning id into new_id;
        created := created + 1;
        ids := ids || new_id;
      end if;
    exception when others then
      skipped := skipped + 1;
      errs := errs || jsonb_build_object('row', idx, 'error',
        case when sqlstate = '23505' and sqlerrm like '%utr%' then 'This UPI reference number is already used by another player'
             when sqlstate = '23505' then 'A player with this name and flat number already exists'
             else sqlerrm end);
    end;
  end loop;

  if p_mark_eligible then
    update public.players set auction_eligible = true
     where id = any (ids) and status = 'approved' and not is_archived;
  end if;

  insert into public.import_batches (file_name, total_rows, created_count, updated_count, skipped_count, errors)
  values (left(p_file_name, 200), idx, created, updated, skipped, errs)
  returning id into batch_id;

  perform public.log_audit('players.import', 'import_batches', batch_id::text,
    jsonb_build_object('file', p_file_name, 'created', created, 'updated', updated, 'skipped', skipped));

  return jsonb_build_object('batch_id', batch_id, 'total', idx, 'created', created, 'updated', updated,
                            'skipped', skipped, 'errors', errs, 'player_ids', to_jsonb(ids));
end $$;

-- ---------------------------------------------------------------------------
-- Admin read model: recreate so it includes the new columns.
-- ---------------------------------------------------------------------------
drop view public.admin_players;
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

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.submit_registration(jsonb), public.check_registration_status(text, text),
  public.set_payment_status(uuid[], public.payment_status, text), public.teams_enforce_limit(),
  public.normalize_flat(text), public.normalize_jersey(text)
from public, anon, authenticated;
grant execute on function public.submit_registration(jsonb), public.check_registration_status(text, text) to service_role;
grant execute on function public.set_payment_status(uuid[], public.payment_status, text),
  public.set_players_status(uuid[], public.registration_status, text),
  public.import_players(text, jsonb, public.registration_status, boolean, boolean),
  public.normalize_flat(text), public.normalize_jersey(text)
to authenticated;

-- Player photos may now be up to 10 MB.
update storage.buckets set file_size_limit = 10485760 where id = 'player-photos';

-- ---------------------------------------------------------------------------
-- Website copy that described the old form (only rows nobody has edited).
-- ---------------------------------------------------------------------------
update public.faqs
   set answer = 'After you pay and submit the form you get a Registration ID (for example KPL27-0001) and can download an acknowledgement. Use the Registration Status page with your Registration ID and flat number to track it.'
 where question = 'How do I know my registration was received?'
   and answer like '%mobile number and date of birth%';
update public.faqs
   set answer = 'No. Your flat number, payment details and photo are private and visible only to authorised administrators. Only your name, playing role and photograph appear publicly once you join a team.'
 where question = 'Is my personal information public?'
   and answer like 'No. Contact details and documents are private%';
insert into public.faqs (question, answer, sort_order)
select 'How do I pay the registration fee?',
       'Pay the fee by UPI from the registration form, then type the 12-digit UPI reference number (UTR) from your payment app. The committee checks every reference number against the bank account before approving a registration, so screenshots alone are not accepted.',
       2
where not exists (select 1 from public.faqs where question = 'How do I pay the registration fee?');

update public.site_pages
   set body = $$- Players must complete the official online registration and pay the registration fee before the deadline.
- Give your real full name and flat number; false information leads to disqualification.
- A recent, clear photograph is mandatory. It is shown on the big screen during the auction.
- Only players whose payment is verified and who are approved by the organising committee enter the auction pool.$$
 where key = 'eligibility' and body like '%Age limits and any additional criteria%';
