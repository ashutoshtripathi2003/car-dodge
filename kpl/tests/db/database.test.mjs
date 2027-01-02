// Database tests: RLS/permissions, registration rules, the auction engine and
// its behaviour under concurrent requests. Run with `npm run test:db`
// (requires a local PostgreSQL; see scripts/local-stack).
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import { createTestDatabase, TEST_URL } from './setup.mjs';

let pool;
const uid = () => crypto.randomUUID();

/** Run fn inside a transaction as the given role/user (RLS applies). */
async function as(role, userId, fn, extraClaims = {}) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const claims = { role, ...(userId ? { sub: userId } : {}), aal: 'aal1', ...extraClaims };
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await c.query(`set local role ${role}`);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
const asSuper = (fn) => as('authenticated', ids.superAdmin, fn);
const asAuction = (fn) => as('authenticated', ids.auctionAdmin, fn);
const asRegistration = (fn) => as('authenticated', ids.registrationAdmin, fn);
const asContent = (fn) => as('authenticated', ids.contentAdmin, fn);
const asService = (fn) => as('service_role', null, fn);
const asAnon = (fn) => as('anon', null, fn);
const rpc = (c, name, args) =>
  c.query(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args).then((r) => r.rows[0].r);

const ids = {};
let counter = 100000000000;
function playerPayload(overrides = {}) {
  counter += 1;
  return {
    submission_token: uid(),
    full_name: `Player ${counter}`,
    flat_number: `a-${counter % 100000}`,
    mobile: '9876543210',
    playing_role: 'bowler',
    jersey_name: 'rocky',
    tshirt_size: 'L',
    photo_path: `registrations/${uid()}/photo.jpg`,
    payment_utr: String(counter),
    ...overrides,
  };
}

async function makeAdmin(role) {
  const id = uid();
  const c = await pool.connect();
  await c.query('insert into auth.users (id, email) values ($1, $2)', [id, `${role}@kpl.test`]);
  await c.query('insert into public.admin_profiles (id, email, full_name, role) values ($1, $2, $3, $4)', [
    id, `${role}@kpl.test`, `Test ${role}`, role,
  ]);
  c.release();
  return id;
}

// Everyone who registers is auction-ready; there is no approval step.
async function approvedEligiblePlayer(extra = {}) {
  const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload(extra)]));
  return r.player_id;
}

async function makeTeam(name, purse = 100000, extra = {}) {
  return asSuper(async (c) => {
    // Two letters from the name and three random ones, so runs on the same database do not collide.
    const short = (name.replace(/[^A-Z]/g, '').slice(0, 2) || 'TM').padEnd(2, 'X');
    const { rows } = await c.query(
      `insert into public.teams (name, short_name, slug, initial_purse, max_squad_size)
       values ($1, $2, $3, $4, $5) returning id`,
      [name, short + Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, '0'), name.toLowerCase().replace(/\s+/g, '-') + '-' + counter++, purse, extra.max_squad_size ?? null],
    );
    return rows[0].id;
  });
}

async function expectError(promise, pattern) {
  await assert.rejects(promise, (e) => {
    assert.match(e.message, pattern);
    return true;
  });
}

before(async () => {
  await createTestDatabase();
  pool = new pg.Pool({ connectionString: TEST_URL, max: 40 });
  ids.superAdmin = await makeAdmin('super_admin');
  ids.auctionAdmin = await makeAdmin('auction_admin');
  ids.registrationAdmin = await makeAdmin('registration_admin');
  ids.contentAdmin = await makeAdmin('content_admin');
  // Deterministic auction rules for the tests.
  await asSuper((c) =>
    c.query(`update public.auction_settings set bid_increment_rules = '[{"from":0,"increment":1000},{"from":10000,"increment":2000}]',
             lot_timer_seconds = 60, bid_timer_seconds = 30, reserve_per_open_slot = 0, min_squad_size = 1, max_squad_size = 15`),
  );
  // Payments must be set up before registrations are accepted; the tests create more than four teams.
  await asSuper((c) => c.query(`update public.site_settings set upi_id = 'kplcommittee@okaxis', max_teams = 20`));
});

after(async () => {
  await pool?.end();
});

describe('public access', () => {
  test('anonymous visitors cannot read private tables', async () => {
    for (const t of ['players', 'player_documents', 'bids', 'team_contacts', 'audit_logs', 'admin_profiles', 'teams', 'rate_limits']) {
      await expectError(asAnon((c) => c.query(`select * from public.${t} limit 1`)), /permission denied/);
    }
  });
  test('anonymous visitors can read curated public views and content', async () => {
    await asAnon(async (c) => {
      for (const v of ['public_teams', 'public_squads', 'public_fixtures', 'public_points_table', 'site_pages', 'site_settings', 'faqs']) {
        await c.query(`select * from public.${v} limit 1`);
      }
    });
  });
  test('anonymous visitors cannot call registration or admin routines directly', async () => {
    await expectError(asAnon((c) => rpc(c, 'submit_registration', [playerPayload()])), /permission denied/);
    await expectError(asAnon((c) => rpc(c, 'auction_start', [uid()])), /permission denied/);
    await expectError(asAnon((c) => rpc(c, 'check_registration_status', ['KPL27-0001', 'A-1'])), /permission denied/);
  });
  test('unpublished announcements are hidden from the public', async () => {
    await asContent((c) =>
      c.query(`insert into public.announcements (title, slug, body, is_published) values ('Draft notice', 'draft-notice', 'x', false),
               ('Live notice', 'live-notice', 'y', true)`),
    );
    const rows = await asAnon((c) => c.query('select slug from public.announcements').then((r) => r.rows.map((x) => x.slug)));
    assert.ok(rows.includes('live-notice'));
    assert.ok(!rows.includes('draft-notice'));
  });
});

describe('registration', () => {
  test('creates a sequential registration ID and is idempotent per submission token', async () => {
    const payload = playerPayload();
    const first = await asService((c) => rpc(c, 'submit_registration', [payload]));
    assert.match(first.registration_id, /^KPL27-\d{4}$/);
    assert.equal(first.duplicate_submission, false);
    const retry = await asService((c) => rpc(c, 'submit_registration', [payload]));
    assert.equal(retry.registration_id, first.registration_id);
    assert.equal(retry.duplicate_submission, true);
  });
  test('rejects a second registration for the same name and flat, and a reused UPI reference', async () => {
    const p = playerPayload();
    await asService((c) => rpc(c, 'submit_registration', [p]));
    await expectError(
      asService((c) => rpc(c, 'submit_registration', [playerPayload({ full_name: `  ${p.full_name.toLowerCase()} `, flat_number: ` ${p.flat_number.toUpperCase()} ` })])),
      /KPL_DUPLICATE_PLAYER/,
    );
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ payment_utr: p.payment_utr })])), /KPL_DUPLICATE_UTR/);
    // Same name in another flat is a different person.
    await asService((c) => rpc(c, 'submit_registration', [playerPayload({ full_name: p.full_name })]));
  });
  test('the admin dashboard loads when a player gave no role, and takes a 5XL jersey', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ playing_role: null, tshirt_size: '5XL' })]));
    const row = await asSuper((c) => c.query('select playing_role, tshirt_size from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.deepEqual(row, { playing_role: null, tshirt_size: '5XL' });
    const stats = await asSuper((c) => c.query('select public.admin_dashboard_stats() as s').then((x) => x.rows[0].s));
    assert.ok(stats.roles.not_given >= 1);
  });
  test('jersey names may include numbers, but not other symbols or more than 15 characters', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ jersey_name: 'rocky 7' })]));
    const row = await asSuper((c) => c.query('select jersey_name from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.equal(row.jersey_name, 'ROCKY 7');
    const r2 = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ jersey_name: '07 MSD' })]));
    assert.ok(r2.player_id);
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ jersey_name: 'ROCKY#7' })])), /jersey_name|check/);
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ jersey_name: 'ABCDEFGHIJ 12345' })])), /jersey_name|check/);
  });
  test('stores normalised flat and jersey names with a pending payment of the configured fee', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ flat_number: 'b  204', mobile: '+91 98765-43210', jersey_name: 'k. rahul', payment_utr: '4321 5678 9012' })]));
    const row = await asSuper((c) => c.query('select flat_number, mobile, jersey_name, payment_status, payment_amount, payment_utr from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.deepEqual(row, { flat_number: 'B 204', mobile: '9876543210', jersey_name: 'K. RAHUL', payment_status: 'pending', payment_amount: 350, payment_utr: '432156789012' });
    // A mobile number is required and must be a 10-digit Indian number; family members may share one.
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ mobile: undefined })])), /10-digit mobile/);
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ mobile: '12345 67890' })])), /10-digit mobile/);
    await asService((c) => rpc(c, 'submit_registration', [playerPayload({ mobile: '09876543210' })]));
    // The role is saved; a missing role is accepted (older page), anything outside the three choices is refused.
    const role = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ playing_role: 'all_rounder' })]));
    assert.equal(await asSuper((c) => c.query('select playing_role from public.players where id = $1', [role.player_id]).then((x) => x.rows[0].playing_role)), 'all_rounder');
    const noRole = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ playing_role: undefined })]));
    assert.equal(await asSuper((c) => c.query('select playing_role from public.players where id = $1', [noRole.player_id]).then((x) => x.rows[0].playing_role)), null);
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ playing_role: 'wicketkeeper' })])), /batsman, bowler or all-rounder/);
  });
  test('honours the registration window and needs UPI set up and a 12-digit reference', async () => {
    await asSuper((c) => c.query('update public.site_settings set registration_open = false'));
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload()])), /KPL_REGISTRATION_CLOSED/);
    await asSuper((c) => c.query('update public.site_settings set registration_open = true, upi_id = null'));
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload()])), /KPL_PAYMENTS_NOT_SET_UP/);
    // An uploaded QR code on its own is enough.
    await asSuper((c) => c.query(`update public.site_settings set payment_qr_path = 'site/${uid()}.png'`));
    await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await expectError(asContent((c) => c.query(`update public.site_settings set payment_qr_path = null`)), /KPL_FORBIDDEN/);
    await asSuper((c) => c.query(`update public.site_settings set upi_id = 'kplcommittee@okaxis', payment_qr_path = null`));
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ payment_utr: '12345' })])), /12-digit/);
  });
  test('status lookup requires the registration ID and flat number', async () => {
    const p = playerPayload();
    const r = await asService((c) => rpc(c, 'submit_registration', [p]));
    const ok = await asService((c) => rpc(c, 'check_registration_status', [r.registration_id.toLowerCase(), p.flat_number.toUpperCase()]));
    assert.equal(ok.status, 'approved');
    assert.equal(ok.payment_status, 'pending');
    assert.equal(ok.full_name, p.full_name);
    assert.equal(ok.flat_number, undefined, 'flat number is never echoed');
    assert.equal(ok.payment_utr, undefined, 'UPI reference is never echoed');
    assert.equal(ok.mobile, undefined, 'mobile number is never echoed');
    const wrong = await asService((c) => rpc(c, 'check_registration_status', [r.registration_id, 'Z-999']));
    assert.equal(wrong, null);
  });
  test('registration IDs are permanent', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await expectError(asRegistration((c) => c.query(`update public.players set registration_id = 'KPL27-9999' where id = $1`, [r.player_id])), /permanent/);
  });
});

describe('payments', () => {
  test('a new registration is auction-ready at once, whatever its payment shows', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    const before = await asSuper((c) => c.query('select status, auction_eligible, payment_status from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.deepEqual(before, { status: 'approved', auction_eligible: true, payment_status: 'pending' });
    // Trying to un-approve a player changes nothing.
    await asRegistration((c) => c.query(`update public.players set status = 'rejected', auction_eligible = false where id = $1`, [r.player_id]));
    const still = await asSuper((c) => c.query('select status, auction_eligible from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.deepEqual(still, { status: 'approved', auction_eligible: true });
    await asRegistration((c) => rpc(c, 'set_payment_status', [[r.player_id], 'verified', null]));
    const row = await asSuper((c) => c.query('select payment_verified_by, payment_verified_at from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.equal(row.payment_verified_by, ids.registrationAdmin);
    assert.ok(row.payment_verified_at);
  });
  test('archiving takes a player out of the auction; restoring puts them back', async () => {
    const pid = await approvedEligiblePlayer();
    await asRegistration((c) => c.query('update public.players set is_archived = true where id = $1', [pid]));
    const a = await asSuper((c) => c.query('select auction_eligible from public.players where id = $1', [pid]).then((x) => x.rows[0]));
    assert.equal(a.auction_eligible, false);
    await asRegistration((c) => c.query('update public.players set is_archived = false where id = $1', [pid]));
    const b = await asSuper((c) => c.query('select auction_eligible from public.players where id = $1', [pid]).then((x) => x.rows[0]));
    assert.equal(b.auction_eligible, true);
  });
  test('only reviewers can change payment status; content and auction admins cannot', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await expectError(asContent((c) => rpc(c, 'set_payment_status', [[r.player_id], 'verified', null])), /KPL_FORBIDDEN/);
    await expectError(asAuction((c) => rpc(c, 'set_payment_status', [[r.player_id], 'verified', null])), /KPL_FORBIDDEN/);
    await expectError(asAnon((c) => rpc(c, 'set_payment_status', [[r.player_id], 'verified', null])), /permission denied/);
  });
  test('a payment issue needs a note saying what is wrong', async () => {
    const p = playerPayload();
    const r = await asService((c) => rpc(c, 'submit_registration', [p]));
    await expectError(asRegistration((c) => rpc(c, 'set_payment_status', [[r.player_id], 'rejected', null])), /issue|reason|note/i);
    await expectError(asRegistration((c) => rpc(c, 'set_payment_status', [[r.player_id], 'pending', null])), /KPL_/);
    await asRegistration((c) => rpc(c, 'set_payment_status', [[r.player_id], 'rejected', 'Reference not in the bank statement']));
    const st = await asService((c) => rpc(c, 'check_registration_status', [r.registration_id, p.flat_number]));
    assert.equal(st.payment_status, 'rejected');
    assert.equal(st.payment_note, 'Reference not in the bank statement');
    const audit = await asSuper((c) => c.query(`select count(*)::int n from public.audit_logs where action = 'players.payment_rejected' and entity_id like $1`, [`%${r.player_id}%`]));
    assert.equal(audit.rows[0].n, 1);
  });
  test('a payment issue is only a note: the player stays auction-ready', async () => {
    const pid = await approvedEligiblePlayer();
    await asRegistration((c) => rpc(c, 'set_payment_status', [[pid], 'rejected', 'Paid 300, 50 short']));
    const row = await asSuper((c) => c.query('select payment_status, auction_eligible from public.players where id = $1', [pid]).then((x) => x.rows[0]));
    assert.deepEqual(row, { payment_status: 'rejected', auction_eligible: true });
  });
  test('a payment can be marked as paid offline', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await asRegistration((c) => rpc(c, 'set_payment_status', [[r.player_id], 'offline', 'Paid cash to the treasurer']));
  });
  test('payment screenshots: only the owner deletes them, and only once the payment is checked', async () => {
    const proof = (id) => asSuper((c) => c.query('select payment_proof_path, payment_utr, payment_status from public.players where id = $1', [id]).then((x) => x.rows[0]));
    const a = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ payment_proof_path: `registrations/${uid()}/payment.jpg` })]));
    const b = await asService((c) => rpc(c, 'submit_registration', [playerPayload({ payment_proof_path: `registrations/${uid()}/payment.png` })]));
    // Not checked yet: refused, nothing changes.
    await expectError(asSuper((c) => rpc(c, 'delete_payment_screenshots', [[a.player_id]])), /not marked received/);
    // Payment checkers and other admins cannot delete; the public cannot call it at all.
    await asRegistration((c) => rpc(c, 'set_payment_status', [[a.player_id], 'verified', null]));
    await asRegistration((c) => rpc(c, 'set_payment_status', [[b.player_id], 'offline', 'Cash']));
    await expectError(asRegistration((c) => rpc(c, 'delete_payment_screenshots', [[a.player_id]])), /KPL_FORBIDDEN/);
    await expectError(asAuction((c) => rpc(c, 'delete_payment_screenshots', [[a.player_id]])), /KPL_FORBIDDEN/);
    await expectError(asAnon((c) => rpc(c, 'delete_payment_screenshots', [[a.player_id]])), /permission denied/);
    const before = await proof(a.player_id);
    assert.ok(before.payment_proof_path);
    // The owner deletes both; the files to remove from storage come back.
    const res = await asSuper((c) => rpc(c, 'delete_payment_screenshots', [[a.player_id, b.player_id]]));
    assert.equal(res.deleted, 2);
    assert.equal(res.files.length, 2);
    assert.ok(res.files.every((f) => f.bucket === 'player-documents'));
    assert.ok(res.files.some((f) => f.path === before.payment_proof_path));
    const after = await proof(a.player_id);
    assert.equal(after.payment_proof_path, null);
    assert.equal(after.payment_utr, before.payment_utr);
    assert.equal(after.payment_status, 'verified');
    // Running it again finds nothing to delete.
    const again = await asSuper((c) => rpc(c, 'delete_payment_screenshots', [[a.player_id]]));
    assert.equal(again.deleted, 0);
    const audit = await asSuper((c) => c.query(`select count(*)::int n from public.audit_logs where action = 'players.payment_screenshot_deleted' and details::text like $1`, [`%${a.registration_id}%`]));
    assert.equal(audit.rows[0].n, 1);
  });
  test('big screen sounds: only the owner sets them, and only sound files in sounds/', async () => {
    const good = { music: `sounds/${uid()}.mp3`, truck: `r2:sounds/${uid()}.m4a` };
    const set = (who, v) => who((c) => c.query('update public.auction_settings set display_sounds = $1 where id returning display_sounds', [JSON.stringify(v)]).then((x) => x.rows));
    try {
      assert.deepEqual((await set(asSuper, good))[0].display_sounds, good);
      // Other admins change nothing (row security hides the row from the update).
      assert.equal((await set(asAuction, {})).length, 0);
      await expectError(set(asAnon, {}), /permission denied/);
      // Unknown slots, other folders and non-sound files are refused.
      await expectError(set(asSuper, { siren: `sounds/${uid()}.mp3` }), /display_sounds_check/);
      await expectError(set(asSuper, { horn: `teams/${uid()}.mp3` }), /display_sounds_check/);
      await expectError(set(asSuper, { horn: `sounds/${uid()}.exe` }), /display_sounds_check/);
      await expectError(set(asSuper, { horn: 5 }), /display_sounds_check/);
      await expectError(set(asSuper, []), /display_sounds_check/);
    } finally {
      await set(asSuper, {});
    }
  });
  test('the database refuses more active teams than the league allows', async () => {
    const active = await asSuper((c) => c.query('select count(*)::int n from public.teams where is_active').then((x) => x.rows[0].n));
    await asSuper((c) => c.query('update public.site_settings set max_teams = $1', [Math.max(2, active)]));
    try {
      if (active >= 2) await expectError(makeTeam('Overflow Eleven'), /the league has/);
      else {
        await makeTeam('Limit One');
        await makeTeam('Limit Two');
        await expectError(makeTeam('Limit Three'), /the league has/);
      }
    } finally {
      await asSuper((c) => c.query('update public.site_settings set max_teams = 20'));
    }
  });
});

describe('role-based access', () => {
  test('content admins see no player data; registration admins do', async () => {
    const n = await asContent((c) => c.query('select count(*)::int as n from public.players').then((r) => r.rows[0].n));
    assert.equal(n, 0);
    const m = await asRegistration((c) => c.query('select count(*)::int as n from public.players').then((r) => r.rows[0].n));
    assert.ok(m > 0);
  });
  test('auction admins cannot change player records', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await expectError(asAuction((c) => rpc(c, 'set_players_status', [[r.player_id], 'approved', null])), /KPL_FORBIDDEN/);
  });
  test('registration admins cannot run the auction or manage teams', async () => {
    await expectError(asRegistration((c) => rpc(c, 'auction_start', [uid()])), /KPL_FORBIDDEN/);
    await expectError(
      asRegistration((c) => c.query(`insert into public.teams (name, short_name, slug, initial_purse) values ('X', 'XX', 'x', 1)`)),
      /row-level security/,
    );
  });
  test('admins cannot change their own role; the last super admin is protected', async () => {
    await expectError(asSuper((c) => c.query(`update public.admin_profiles set role = 'content_admin' where id = $1`, [ids.superAdmin])), /your own role/);
    const c = await pool.connect();
    await expectError(c.query(`update public.admin_profiles set is_active = false where id = $1`, [ids.superAdmin]), /at least one active Super Admin/);
    c.release();
  });
  test('the audit log is append-only, even for the database owner', async () => {
    const c = await pool.connect();
    const { rows } = await c.query('select id from public.audit_logs limit 1');
    assert.ok(rows.length, 'actions were audited');
    await expectError(c.query('delete from public.audit_logs where id = $1', [rows[0].id]), /cannot be modified/);
    await expectError(c.query(`update public.audit_logs set action = 'x' where id = $1`, [rows[0].id]), /cannot be modified/);
    c.release();
  });
  test('team purse counters cannot be edited directly', async () => {
    const team = await makeTeam('Guard Testers');
    await expectError(asSuper((c) => c.query('update public.teams set purse_spent = 5 where id = $1', [team])), /maintained by the auction engine/);
  });
  test('mandatory MFA blocks AAL1 admin sessions', async () => {
    await asSuper((c) => c.query('update public.platform_settings set require_admin_mfa = true'));
    const n = await asRegistration((c) => c.query('select count(*)::int as n from public.players').then((r) => r.rows[0].n));
    assert.equal(n, 0, 'AAL1 session sees nothing');
    const m = await as('authenticated', ids.registrationAdmin, (c) => c.query('select count(*)::int as n from public.players').then((r) => r.rows[0].n), { aal: 'aal2' });
    assert.ok(m > 0, 'AAL2 session works');
    await as('authenticated', ids.superAdmin, (c) => c.query('update public.platform_settings set require_admin_mfa = false'), { aal: 'aal2' });
  });
});

describe('auction engine', () => {
  const ctx = {};
  before(async () => {
    ctx.teamA = await makeTeam('Alpha Strikers', 30000);
    ctx.teamB = await makeTeam('Bravo Titans', 30000);
    ctx.teamC = await makeTeam('Charlie Kings', 30000, { max_squad_size: 1 });
    ctx.players = [];
    for (let i = 0; i < 8; i++) ctx.players.push(await approvedEligiblePlayer());
    ctx.auction = await asAuction((c) =>
      c.query(`insert into public.auctions (name) values ('KPL 2027 Player Auction') returning id`).then((r) => r.rows[0].id),
    );
    ctx.cat = await asAuction((c) =>
      c.query(`insert into public.player_categories (name, base_price, max_per_team) values ('Marquee', 5000, 1) returning id`).then((r) => r.rows[0].id),
    );
    const added = await asAuction((c) => rpc(c, 'auction_add_to_pool', [ctx.auction, ctx.players.slice(0, 2), ctx.cat, null]));
    assert.equal(added, 2);
    await asAuction((c) => rpc(c, 'auction_add_to_pool', [ctx.auction, ctx.players.slice(2), null, 2000]));
  });

  const state = () => asAuction((c) => rpc(c, 'get_auction_state', [ctx.auction]));

  test('archived players cannot join the pool', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await asRegistration((c) => c.query('update public.players set is_archived = true where id = $1', [r.player_id]));
    await expectError(asAuction((c) => rpc(c, 'auction_add_to_pool', [ctx.auction, [r.player_id], null, null])), /approved, auction-eligible/);
  });

  test('bids are refused before the auction starts', async () => {
    const s = await state();
    await expectError(asAuction((c) => rpc(c, 'auction_open_lot', [s.upcoming[0].id])), /KPL_AUCTION_NOT_LIVE/);
  });

  test('full bidding cycle with validation', async () => {
    await asAuction((c) => rpc(c, 'auction_start', [ctx.auction]));
    const lotId = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    let s = await state();
    assert.equal(s.current.lot.id, lotId);
    assert.equal(Number(s.current.min_next_bid), 5000, 'first bid is the base price');

    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, 4000, null])), /KPL_BID_TOO_LOW/);
    await asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, 5000, null]));
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, 6000, 5000])), /already holds the highest bid/);
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamB, 6000, null])), /KPL_STALE_BID/);
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamB, 5500, 5000])), /KPL_BID_TOO_LOW/);
    await asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamB, 6000, 5000]));
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, 40000, 6000])), /KPL_INSUFFICIENT_PURSE/);
    await asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, 12000, 6000]));
    s = await state();
    assert.equal(Number(s.current.min_next_bid), 14000, 'increment rule switches above 10,000');

    // Cancel the last bid: Bravo's 6,000 becomes the highest again.
    await expectError(asAuction((c) => rpc(c, 'auction_cancel_last_bid', [lotId, ''])), /reason is required/);
    await asAuction((c) => rpc(c, 'auction_cancel_last_bid', [lotId, 'Operator error']));
    s = await state();
    assert.equal(Number(s.current.lot.current_bid), 6000);
    assert.equal(s.current.lot.current_team_id, ctx.teamB);

    await expectError(asAuction((c) => rpc(c, 'auction_mark_unsold', [lotId])), /active bid/);
    await expectError(asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction])), /confirm the sale or cancel/);
    await expectError(asAuction((c) => rpc(c, 'auction_confirm_sale', [lotId, 5000, ctx.teamB])), /KPL_STALE_BID/);
    const sale = await asAuction((c) => rpc(c, 'auction_confirm_sale', [lotId, 6000, ctx.teamB]));
    assert.equal(Number(sale.purse_remaining), 24000);

    const team = await asSuper((c) => c.query('select purse_spent, players_bought from public.teams where id = $1', [ctx.teamB]).then((r) => r.rows[0]));
    assert.equal(Number(team.purse_spent), 6000);
    assert.equal(team.players_bought, 1);
    const squad = await asAnon((c) => c.query('select * from public.public_squads where team_id = $1', [ctx.teamB]).then((r) => r.rows));
    assert.equal(squad.length, 1, 'sold player appears in the public squad');
    assert.equal(squad[0].mobile, undefined);
  });

  test('a sold player cannot be auctioned or sold again', async () => {
    const lot = await asAuction((c) => c.query(`select * from public.auction_lots where status = 'sold' limit 1`).then((r) => r.rows[0]));
    await expectError(asAuction((c) => rpc(c, 'auction_open_lot', [lot.id])), /cannot be opened/);
    await expectError(asAuction((c) => rpc(c, 'auction_reauction_lot', [lot.id, null])), /only unsold or withdrawn/);
    const other = await asAuction((c) => c.query(`insert into public.auctions (name) values ('Second round') returning id`).then((r) => r.rows[0].id));
    await expectError(asAuction((c) => rpc(c, 'auction_add_to_pool', [other, [lot.player_id], null, null])), /already in a squad/);
  });

  test('category caps, squad limits, unsold, withdraw and re-auction', async () => {
    // Second Marquee player: Bravo already owns a Marquee player (cap 1).
    const lot2 = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lot2, ctx.teamB, 5000, null])), /KPL_CATEGORY_LIMIT/);
    await asAuction((c) => rpc(c, 'auction_place_bid', [lot2, ctx.teamC, 5000, null]));
    await asAuction((c) => rpc(c, 'auction_confirm_sale', [lot2, 5000, ctx.teamC]));
    // Charlie's squad (limit 1) is now full.
    const lot3 = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lot3, ctx.teamC, 2000, null])), /KPL_SQUAD_FULL/);
    await asAuction((c) => rpc(c, 'auction_mark_unsold', [lot3]));
    const lot4 = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    await expectError(asAuction((c) => rpc(c, 'auction_withdraw_lot', [lot4, 'x'])), /reason is required/);
    await asAuction((c) => rpc(c, 'auction_withdraw_lot', [lot4, 'Injured']));
    await asAuction((c) => rpc(c, 'auction_reauction_lot', [lot3, 1500]));
    const s = await state();
    assert.equal(s.counts.sold, 2);
    assert.equal(s.counts.withdrawn, 1);
    const requeued = await asAuction((c) => c.query('select status, round, base_price from public.auction_lots where id = $1', [lot3]).then((r) => r.rows[0]));
    assert.deepEqual([requeued.status, requeued.round, Number(requeued.base_price)], ['queued', 2, 1500]);
  });

  test('pause, timer expiry and resume', async () => {
    const lot = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    await asAuction((c) => rpc(c, 'auction_pause', [ctx.auction]));
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lot, ctx.teamA, 2000, null])), /KPL_AUCTION_PAUSED/);
    await asAuction((c) => rpc(c, 'auction_resume', [ctx.auction]));
    const c0 = await pool.connect();
    await c0.query(`begin; select set_config('kpl.internal', 'on', true);
                    update public.auctions set timer_ends_at = now() - interval '1 second' where id = '${ctx.auction}'; commit;`);
    c0.release();
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lot, ctx.teamA, 2000, null])), /KPL_TIMER_EXPIRED/);
    await asAuction((c) => rpc(c, 'auction_reset_timer', [ctx.auction]));
    await asAuction((c) => rpc(c, 'auction_place_bid', [lot, ctx.teamA, 2000, null]));
  });

  test('concurrent bids: exactly one wins, no duplicates', async () => {
    const s = await state();
    const lot = s.current.lot;
    const expected = Number(lot.current_bid);
    const bidders = [ctx.teamB, ctx.teamB, ctx.teamB, ctx.teamB, ctx.teamB];
    const results = await Promise.allSettled(
      Array.from({ length: 24 }, (_, i) =>
        asAuction((c) => rpc(c, 'auction_place_bid', [lot.id, bidders[i % bidders.length], expected + 1000, expected])),
      ),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    assert.equal(ok.length, 1, `exactly one concurrent bid succeeds (got ${ok.length})`);
    for (const r of results.filter((x) => x.status === 'rejected')) {
      assert.match(r.reason.message, /KPL_STALE_BID|already holds/);
    }
    const active = await asSuper((c) =>
      c.query('select count(*)::int n from public.bids where lot_id = $1 and round = $2 and not is_cancelled', [lot.id, lot.round]).then((r) => r.rows[0].n),
    );
    assert.equal(active, 2);
  });

  test('concurrent bids from different teams at different amounts stay consistent', async () => {
    const s = await state();
    const lot = s.current.lot;
    const base = Number(lot.current_bid);
    const results = await Promise.allSettled(
      [ctx.teamA, ctx.teamC, ctx.teamA].map((t, i) =>
        asAuction((c) => rpc(c, 'auction_place_bid', [lot.id, t, base + 1000 * (i + 1), base])),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const after = await state();
    const last = after.current.bids.find((b) => !b.is_cancelled);
    assert.equal(Number(after.current.lot.current_bid), Number(last.amount));
  });

  test('concurrent sale confirmations: the player is sold exactly once', async () => {
    const s = await state();
    const lot = s.current.lot;
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        asAuction((c) => rpc(c, 'auction_confirm_sale', [lot.id, Number(lot.current_bid), lot.current_team_id])),
      ),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const members = await asSuper((c) => c.query('select count(*)::int n from public.team_members where player_id = $1', [lot.player_id]));
    assert.equal(members.rows[0].n, 1);
  });

  test('reverse sale is Super Admin only and refunds the purse', async () => {
    const lot = await asSuper((c) => c.query(`select * from public.auction_lots where status = 'sold' order by sold_at desc limit 1`).then((r) => r.rows[0]));
    await expectError(asAuction((c) => rpc(c, 'auction_reverse_sale', [lot.id, 'Wrong team'])), /KPL_FORBIDDEN/);
    const before = await asSuper((c) => c.query('select purse_spent from public.teams where id = $1', [lot.sold_team_id]).then((r) => Number(r.rows[0].purse_spent)));
    await asSuper((c) => rpc(c, 'auction_reverse_sale', [lot.id, 'Wrong team selected']));
    const afterSpent = await asSuper((c) => c.query('select purse_spent from public.teams where id = $1', [lot.sold_team_id]).then((r) => Number(r.rows[0].purse_spent)));
    assert.equal(afterSpent, before - Number(lot.sold_price));
  });

  test('purse and squad counters always match the squads', async () => {
    const rows = await asSuper((c) =>
      c.query(`select t.id, t.purse_spent, t.players_bought,
                      coalesce(sum(m.price), 0) as sum_price, count(m.id)::int as members
               from public.teams t left join public.team_members m on m.team_id = t.id group by t.id`).then((r) => r.rows),
    );
    for (const r of rows) {
      assert.equal(Number(r.purse_spent), Number(r.sum_price));
      assert.equal(r.players_bought, r.members);
    }
  });

  test('ending the auction keeps all data', async () => {
    const lotId = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    const opened = await state();
    await asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, Number(opened.current.min_next_bid), null]));
    await expectError(asAuction((c) => rpc(c, 'auction_end', [ctx.auction])), /confirm the sale or cancel/);
    let again = await state();
    while (again.current?.lot?.current_bid) {
      await asAuction((c) => rpc(c, 'auction_cancel_last_bid', [again.current.lot.id, 'closing']));
      again = await state();
    }
    await asAuction((c) => rpc(c, 'auction_end', [ctx.auction]));
    const end = await state();
    assert.equal(end.auction.status, 'completed');
    assert.ok(end.counts.total >= 8);
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.teamA, 99999, null])), /KPL_AUCTION_NOT_LIVE/);
    const lot = await asSuper((c) => c.query('select status from public.auction_lots where id = $1', [lotId]).then((r) => r.rows[0]));
    assert.ok(['queued', 'unsold'].includes(lot.status), 'an open lot without bids is released when the auction ends');
  });
});

describe('tournament', () => {
  test('points table and net run rate', async () => {
    const a = await makeTeam('Points Alpha');
    const b = await makeTeam('Points Bravo');
    await asContent(async (c) => {
      const f1 = (await c.query(`insert into public.fixtures (match_number, team_a_id, team_b_id, starts_at, venue, status)
                                 values (901, $1, $2, now(), 'Ground', 'completed') returning id`, [a, b])).rows[0].id;
      await c.query(`insert into public.match_results (fixture_id, result_type, winner_team_id, team_a_runs, team_a_wickets, team_a_overs,
                     team_b_runs, team_b_wickets, team_b_overs) values ($1, 'normal', $2, 120, 5, 10.0, 100, 10, 9.3)`, [f1, a]);
    });
    await expectError(
      asContent((c) =>
        c.query(`insert into public.fixtures (match_number, team_a_id, team_b_id, starts_at, venue) values (902, $1, $1, now(), 'G')`, [a]),
      ),
      /check constraint/,
    );
    const rows = await asAnon((c) => c.query('select * from public.public_points_table where team_id = any($1)', [[a, b]]).then((r) => r.rows));
    const ra = rows.find((r) => r.team_id === a);
    const rb = rows.find((r) => r.team_id === b);
    assert.equal(ra.points, 2);
    assert.equal(rb.lost, 1);
    // Alpha: 120/10 overs - 100/10 overs (all out counts full quota) = 2.000
    assert.equal(Number(ra.net_run_rate), 2);
    assert.equal(Number(rb.net_run_rate), -2);
  });
  test('result winner must be one of the two teams', async () => {
    const a = await makeTeam('Res Alpha');
    const b = await makeTeam('Res Bravo');
    const x = await makeTeam('Res Other');
    await expectError(
      asContent(async (c) => {
        const f = (await c.query(`insert into public.fixtures (match_number, team_a_id, team_b_id, starts_at, venue) values (903, $1, $2, now(), 'G') returning id`, [a, b])).rows[0].id;
        await c.query(`insert into public.match_results (fixture_id, result_type, winner_team_id) values ($1, 'normal', $2)`, [f, x]);
      }),
      /winner must be one of the two teams/,
    );
  });
});

describe('import', () => {
  test('imports rows, skips duplicates and keeps registration IDs', async () => {
    const existing = playerPayload();
    const reg = await asService((c) => rpc(c, 'submit_registration', [existing]));
    const rows = [
      { registration_id: 'KPL27-0500', full_name: 'Imported One', flat_number: 'c-101', jersey_name: 'ONE', tshirt_size: 'M', playing_role: 'batsman' },
      { full_name: 'Imported Two', flat_number: 'C-102', tshirt_size: 'XL', payment_utr: '999988887777' },
      { full_name: existing.full_name.toUpperCase(), flat_number: existing.flat_number },
      { full_name: 'Bad size', flat_number: 'C-103', tshirt_size: 'HUGE' },
    ];
    const out = await asRegistration((c) => rpc(c, 'import_players', ['players.xlsx', JSON.stringify(rows), 'approved', true, false]));
    assert.equal(out.created, 2);
    assert.equal(out.skipped, 2);
    assert.match(JSON.stringify(out.errors), new RegExp(reg.registration_id));
    const one = await asSuper((c) => c.query(`select status, auction_eligible, source, payment_status, flat_number from public.players where registration_id = 'KPL27-0500'`).then((r) => r.rows[0]));
    assert.deepEqual(one, { status: 'approved', auction_eligible: true, source: 'import', payment_status: 'offline', flat_number: 'C-101' });
    // A row with a UPI reference waits for a payment check, but is auction-ready all the same.
    const two = await asSuper((c) => c.query(`select status, auction_eligible, payment_status from public.players where full_name = 'Imported Two'`).then((r) => r.rows[0]));
    assert.deepEqual(two, { status: 'approved', auction_eligible: true, payment_status: 'pending' });
  });
});

describe('admin views and pool tools', () => {
  test('admin_players is closed to the public and follows player permissions', async () => {
    await expectError(asAnon((c) => c.query('select * from public.admin_players limit 1')), /permission denied/);
    const content = await asContent((c) => c.query('select count(*)::int as n from public.admin_players').then((r) => r.rows[0].n));
    assert.equal(content, 0);
    const pid = await approvedEligiblePlayer();
    const row = await asRegistration((c) => c.query('select auction_status, payment_status, flat_number from public.admin_players where id = $1', [pid]).then((r) => r.rows[0]));
    assert.equal(row.auction_status, 'eligible');
    assert.equal(row.payment_status, 'pending');
    assert.ok(row.flat_number);
  });

  test('shuffling one category keeps every other lot in its place', async () => {
    const auction = await asAuction((c) => c.query(`insert into public.auctions (name) values ('Shuffle Test') returning id`).then((r) => r.rows[0].id));
    const cat = await asAuction((c) => c.query(`insert into public.player_categories (name, base_price) values ('Shuffle Set', 1000) returning id`).then((r) => r.rows[0].id));
    // Interleave: other, cat, other, cat, other, cat, cat
    for (const inCat of [false, true, false, true, false, true, true]) {
      const p = await approvedEligiblePlayer();
      await asAuction((c) => rpc(c, 'auction_add_to_pool', [auction, [p], inCat ? cat : null, null]));
    }
    const snapshot = () => asAuction((c) => c.query('select id, sequence, category_id from public.auction_lots where auction_id = $1 order by sequence', [auction]).then((r) => r.rows));
    const before = await snapshot();
    for (let i = 0; i < 3; i++) await asAuction((c) => rpc(c, 'auction_shuffle_pool', [auction, cat]));
    const after = await snapshot();
    const others = (rows) => rows.filter((r) => r.category_id !== cat).map((r) => `${r.id}@${r.sequence}`);
    assert.deepEqual(others(after), others(before));
    const slots = (rows) => rows.filter((r) => r.category_id === cat).map((r) => r.sequence).sort((a, b) => a - b);
    assert.deepEqual(slots(after), slots(before));
    assert.deepEqual(new Set(after.map((r) => r.id)), new Set(before.map((r) => r.id)));
    await expectError(asRegistration((c) => rpc(c, 'auction_shuffle_pool', [auction, null])), /KPL_FORBIDDEN/);
  });

  test('room state reports the most recently closed player', async () => {
    const auction = await asAuction((c) => c.query(`insert into public.auctions (name) values ('Closing Test') returning id`).then((r) => r.rows[0].id));
    const team = await makeTeam('Closing Kings', 50000);
    const p = await approvedEligiblePlayer();
    await asAuction((c) => rpc(c, 'auction_add_to_pool', [auction, [p], null, 1000]));
    await asAuction((c) => rpc(c, 'auction_start', [auction]));
    const lot = await asAuction((c) => rpc(c, 'auction_next_lot', [auction]));
    await asAuction((c) => rpc(c, 'auction_place_bid', [lot, team, 1000, null]));
    await asAuction((c) => rpc(c, 'auction_confirm_sale', [lot, 1000, team]));
    const s = await asAuction((c) => rpc(c, 'get_auction_state', [auction]));
    assert.equal(s.current, null);
    assert.equal(s.last_closed.lot_id, lot);
    assert.equal(s.last_closed.status, 'sold');
    assert.equal(s.last_closed.team.id, team);
    assert.equal(s.last_closed.sold_price, 1000);
    await asAuction((c) => rpc(c, 'auction_end', [auction]));
  });
});

describe('category draw auction (chits, garage, average last player)', () => {
  const ctx = {};
  before(async () => {
    // Only this suite's four teams take part.
    ctx.others = await asSuper((c) => c.query('update public.teams set is_active = false where is_active returning id').then((r) => r.rows.map((x) => x.id)));
    ctx.teams = [];
    for (const n of ['Draw Alpha', 'Draw Bravo', 'Draw Charlie', 'Draw Delta']) ctx.teams.push(await makeTeam(n, 20000));
    ctx.auction = await asAuction((c) => c.query(`insert into public.auctions (name) values ('Draw Format Auction') returning id`).then((r) => r.rows[0].id));
    ctx.horse = await asAuction((c) => c.query(`insert into public.player_categories (name, base_price) values ('Black Horse Test', 300) returning id`).then((r) => r.rows[0].id));
    ctx.other = await asAuction((c) => c.query(`insert into public.player_categories (name, base_price) values ('Other Set Test', 500) returning id`).then((r) => r.rows[0].id));
    ctx.horsePlayers = [];
    for (let i = 0; i < 4; i++) ctx.horsePlayers.push(await approvedEligiblePlayer());
    await asAuction((c) => rpc(c, 'auction_add_to_pool', [ctx.auction, ctx.horsePlayers, ctx.horse, null]));
    await asAuction(async (c) => rpc(c, 'auction_add_to_pool', [ctx.auction, [await approvedEligiblePlayer()], ctx.other, null]));
  });
  after(async () => {
    await asSuper((c) => c.query('update public.teams set is_active = false where id = any($1::uuid[])', [ctx.teams]));
    await asSuper((c) => c.query('update public.teams set is_active = true where id = any($1::uuid[])', [ctx.others]));
  });

  const state = () => asAuction((c) => rpc(c, 'get_auction_state', [ctx.auction]));
  const lot = (id) => asSuper((c) => c.query('select * from public.auction_lots where id = $1', [id]).then((r) => r.rows[0]));
  const [A, B, C, D] = [0, 1, 2, 3];
  const team = (i) => ctx.teams[i];

  test('the format is chosen before the auction starts', async () => {
    await asAuction((c) => c.query(`update public.auctions set format = 'category_draw' where id = $1`, [ctx.auction]));
    await asAuction((c) => rpc(c, 'auction_start', [ctx.auction]));
    await expectError(asAuction((c) => c.query(`update public.auctions set format = 'queue' where id = $1`, [ctx.auction])), /only be changed before/);
    await expectError(asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction])), /put a category on the board/);
    await expectError(asRegistration((c) => rpc(c, 'auction_set_category', [ctx.auction, ctx.horse])), /KPL_FORBIDDEN/);
  });

  test('a category goes on the board and chits are drawn only from it', async () => {
    await asAuction((c) => rpc(c, 'auction_set_category', [ctx.auction, ctx.horse]));
    let s = await state();
    assert.equal(s.board.category.id, ctx.horse);
    assert.equal(s.board.lots.length, 4);
    assert.equal(s.board.open_teams.length, 4);
    assert.equal(s.board.cap, 1);
    assert.equal(s.board.last_player, null);
    assert.equal(s.categories.find((x) => x.id === ctx.horse).total, 4);

    ctx.first = await asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction]));
    s = await state();
    assert.equal(s.current.lot.id, ctx.first);
    assert.equal(s.current.lot.category_id, ctx.horse);
    assert.equal(s.events[0].event_type, 'chit_drawn');
    assert.equal(s.events[0].data.candidates.length, 4);
    assert.equal(s.events[0].data.garage, false);
    await expectError(asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction])), /finish the current player first/);
    await asAuction((c) => rpc(c, 'auction_place_bid', [ctx.first, team(A), 300, null]));
    await asAuction((c) => rpc(c, 'auction_confirm_sale', [ctx.first, 300, team(A)]));
  });

  test('each team takes one player per category; a player with no bids goes to the garage', async () => {
    ctx.second = await asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction]));
    await expectError(asAuction((c) => rpc(c, 'auction_place_bid', [ctx.second, team(A), 300, null])), /KPL_CATEGORY_LIMIT/);
    const s = await state();
    assert.equal(s.teams.find((t) => t.id === team(A)).category_full, true);
    await asAuction((c) => rpc(c, 'auction_mark_unsold', [ctx.second]));

    // The garage waits until the rest of the category has been auctioned.
    ctx.third = await asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction]));
    assert.notEqual(ctx.third, ctx.second);
    assert.equal((await lot(ctx.second)).status, 'unsold');
    await asAuction((c) => rpc(c, 'auction_place_bid', [ctx.third, team(B), 300, null]));
    await asAuction((c) => rpc(c, 'auction_place_bid', [ctx.third, team(C), 1300, 300]));
    await asAuction((c) => rpc(c, 'auction_place_bid', [ctx.third, team(B), 2300, 1300]));
    await asAuction((c) => rpc(c, 'auction_confirm_sale', [ctx.third, 2300, team(B)]));

    ctx.fourth = await asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction]));
    assert.ok(![ctx.first, ctx.second, ctx.third].includes(ctx.fourth));
    await asAuction((c) => rpc(c, 'auction_mark_unsold', [ctx.fourth]));
  });

  test('garage players come back for bidding, round after round', async () => {
    const drawn = await asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction]));
    assert.ok([ctx.second, ctx.fourth].includes(drawn));
    const s = await state();
    assert.equal(s.events[0].data.garage, true);
    assert.equal(s.current.lot.round, 2);
    await asAuction((c) => rpc(c, 'auction_place_bid', [drawn, team(C), 300, null]));
    await asAuction((c) => rpc(c, 'auction_confirm_sale', [drawn, 300, team(C)]));
    ctx.last = drawn === ctx.second ? ctx.fourth : ctx.second;
  });

  test('the last player goes to the last team at the average price', async () => {
    await expectError(asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction])), /give the last player at the average price/);
    let s = await state();
    const average = Math.round((300 + 2300 + 300) / 3);
    assert.equal(s.board.average, average);
    assert.equal(s.board.last_player.lot_id, ctx.last);
    assert.equal(s.board.last_player.team_id, team(D));
    assert.equal(s.board.last_player.price, average);

    await expectError(asAuction((c) => rpc(c, 'auction_assign_lot', [ctx.last, team(C), average, null])), /KPL_CATEGORY_LIMIT/);
    await expectError(asRegistration((c) => rpc(c, 'auction_assign_lot', [ctx.last, team(D), average, null])), /KPL_FORBIDDEN/);
    await expectError(asAuction((c) => rpc(c, 'auction_assign_lot', [ctx.last, team(D), -1, null])), /price of 0 or more/);
    await asAuction((c) => rpc(c, 'auction_assign_lot', [ctx.last, team(D), average, null]));

    const l = await lot(ctx.last);
    assert.equal(l.status, 'sold');
    assert.equal(l.assigned, true);
    assert.equal(Number(l.sold_price), average);
    const t = await asSuper((c) => c.query('select purse_spent, players_bought from public.teams where id = $1', [team(D)]).then((r) => r.rows[0]));
    assert.deepEqual([Number(t.purse_spent), t.players_bought], [average, 1]);
    s = await state();
    assert.equal(s.events[0].event_type, 'assigned');
    assert.equal(s.events[0].data.at_average, true);
    assert.equal(s.last_closed.assigned, true);
    assert.equal(s.board.open_teams.length, 0);
    assert.equal(s.categories.find((x) => x.id === ctx.horse).sold, 4);
    // An assignment does not move the average.
    assert.equal(s.board.average, average);
    await expectError(asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction])), /every team already has its player/);
  });

  test('an assignment can be reversed like a sale', async () => {
    await asSuper((c) => rpc(c, 'auction_reverse_sale', [ctx.last, 'Wrong team entered']));
    const l = await lot(ctx.last);
    assert.equal(l.status, 'unsold');
    assert.equal(l.assigned, false);
    const t = await asSuper((c) => c.query('select purse_spent, players_bought from public.teams where id = $1', [team(D)]).then((r) => r.rows[0]));
    assert.deepEqual([Number(t.purse_spent), t.players_bought], [0, 0]);
  });

  test('the control room puts the squads on the big screen', async () => {
    const view = () => asSuper((c) => c.query('select display_view from public.auctions where id = $1', [ctx.auction]).then((r) => r.rows[0].display_view));
    assert.equal((await state()).auction.display_view, 'live');
    await expectError(asRegistration((c) => rpc(c, 'auction_show_squads', [ctx.auction, true])), /KPL_FORBIDDEN/);
    await expectError(asAnon((c) => rpc(c, 'auction_show_squads', [ctx.auction, true])), /permission denied/);
    await expectError(asAuction((c) => c.query(`update public.auctions set display_view = 'squads' where id = $1`, [ctx.auction])), /controlled by the auction engine/);
    assert.equal(await asAuction((c) => rpc(c, 'auction_show_squads', [ctx.auction, true])), 'squads');
    assert.equal((await state()).auction.display_view, 'squads');

    const squads = await asAuction((c) => rpc(c, 'get_auction_squads', [ctx.auction]));
    assert.deepEqual(squads.map((t) => t.id), ctx.teams);
    const names = (i) => squads[i].players.map((p) => p.id);
    const playerOf = (lotId) => lot(lotId).then((l) => l.player_id);
    assert.deepEqual(names(A), [await playerOf(ctx.first)]);
    assert.deepEqual(names(B), [await playerOf(ctx.third)]);
    assert.equal(squads[B].players[0].price, 2300);
    assert.equal(squads[B].players[0].category, 'Black Horse Test');
    assert.equal(squads[B].purse_remaining, 20000 - 2300);
    assert.deepEqual(names(D), []);
    await expectError(asRegistration((c) => rpc(c, 'get_auction_squads', [ctx.auction])), /KPL_FORBIDDEN/);
    await expectError(asAnon((c) => rpc(c, 'get_auction_squads', [ctx.auction])), /permission denied/);

    // Drawing a player puts the big screen back on the auction, and squads
    // cannot cover a live player.
    await asAuction((c) => rpc(c, 'auction_set_category', [ctx.auction, ctx.other]));
    const drawn = await asAuction((c) => rpc(c, 'auction_draw_lot', [ctx.auction]));
    assert.equal(await view(), 'live');
    await expectError(asAuction((c) => rpc(c, 'auction_show_squads', [ctx.auction, true])), /finish the current player first/);
    await asAuction((c) => rpc(c, 'auction_mark_unsold', [drawn]));
    await asAuction((c) => rpc(c, 'auction_show_squads', [ctx.auction, true]));
    assert.equal(await asAuction((c) => rpc(c, 'auction_show_squads', [ctx.auction, false])), 'live');
    assert.equal(await view(), 'live');
  });

  test('the next category replaces the board, and the auction ends cleanly', async () => {
    await asAuction((c) => rpc(c, 'auction_set_category', [ctx.auction, ctx.other]));
    const s = await state();
    assert.equal(s.board.category.id, ctx.other);
    assert.equal(s.board.lots.length, 1);
    await asAuction((c) => rpc(c, 'auction_end', [ctx.auction]));
    // The final squads can still be shown once the auction is over.
    assert.equal(await asAuction((c) => rpc(c, 'auction_show_squads', [ctx.auction, true])), 'squads');
  });
});

describe('deleting an auction', () => {
  const ctx = {};
  before(async () => {
    ctx.team = await makeTeam('Delta Royals', 50000);
    ctx.players = [];
    for (let i = 0; i < 3; i++) ctx.players.push(await approvedEligiblePlayer());
    ctx.auction = await asAuction((c) =>
      c.query(`insert into public.auctions (name) values ('Test Run Auction') returning id`).then((r) => r.rows[0].id),
    );
    await asAuction((c) => rpc(c, 'auction_add_to_pool', [ctx.auction, ctx.players, null, 1000]));
    await asAuction((c) => rpc(c, 'auction_start', [ctx.auction]));
    const lotId = await asAuction((c) => rpc(c, 'auction_next_lot', [ctx.auction]));
    await asAuction((c) => rpc(c, 'auction_place_bid', [lotId, ctx.team, 1000, null]));
    await asAuction((c) => rpc(c, 'auction_confirm_sale', [lotId, 1000, ctx.team]));
    ctx.sold = await asSuper((c) => c.query('select player_id from public.auction_lots where id = $1', [lotId]).then((r) => r.rows[0].player_id));
    await asSuper((c) => c.query('update public.teams set captain_player_id = $1 where id = $2', [ctx.sold, ctx.team]));
  });

  test('only a Super Admin can delete, with the right name, and not while live', async () => {
    await expectError(asAuction((c) => rpc(c, 'auction_delete', [ctx.auction, 'Test Run Auction'])), /KPL_FORBIDDEN/);
    await expectError(asSuper((c) => rpc(c, 'auction_delete', [ctx.auction, 'Wrong name'])), /type the auction name/);
    await expectError(asSuper((c) => rpc(c, 'auction_delete', [ctx.auction, 'Test Run Auction'])), /is live/);
  });

  test('a started auction is deleted and everything it did is undone', async () => {
    await asAuction((c) => rpc(c, 'auction_pause', [ctx.auction]));
    const r = await asSuper((c) => rpc(c, 'auction_delete', [ctx.auction, '  test run auction ']));
    assert.equal(r.players_in_pool, 3);
    assert.equal(r.players_released, 1);
    assert.ok(r.bids >= 1);

    const left = await asSuper((c) => c.query(
      `select (select count(*)::int from public.auctions where id = $1) as auctions,
              (select count(*)::int from public.auction_lots where auction_id = $1) as lots,
              (select count(*)::int from public.bids where auction_id = $1) as bids,
              (select count(*)::int from public.auction_events where auction_id = $1) as events,
              (select count(*)::int from public.team_members where player_id = $2) as members`, [ctx.auction, ctx.sold]).then((x) => x.rows[0]));
    assert.deepEqual(left, { auctions: 0, lots: 0, bids: 0, events: 0, members: 0 });

    const t = await asSuper((c) => c.query('select purse_spent, players_bought, captain_player_id from public.teams where id = $1', [ctx.team]).then((x) => x.rows[0]));
    assert.deepEqual([Number(t.purse_spent), t.players_bought, t.captain_player_id], [0, 0, null]);

    const players = await asSuper((c) => c.query('select count(*)::int as n from public.players where id = any($1)', [ctx.players]).then((x) => x.rows[0].n));
    assert.equal(players, 3, 'player registrations are kept');

    // The players can go straight into a new auction.
    const fresh = await asAuction((c) => c.query(`insert into public.auctions (name) values ('Real Auction') returning id`).then((x) => x.rows[0].id));
    assert.equal(await asAuction((c) => rpc(c, 'auction_add_to_pool', [fresh, ctx.players, null, null])), 3);

    const log = await asSuper((c) => c.query(`select details from public.audit_logs where action = 'auction.deleted' order by created_at desc limit 1`).then((x) => x.rows[0]));
    assert.equal(log.details.name, 'Test Run Auction');
  });
});
