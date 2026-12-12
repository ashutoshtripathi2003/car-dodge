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
let mobileCounter = 9000000000;
function playerPayload(overrides = {}) {
  mobileCounter += 1;
  return {
    submission_token: uid(),
    full_name: `Player ${mobileCounter}`,
    date_of_birth: '1998-05-14',
    mobile: String(mobileCounter),
    email: `p${mobileCounter}@example.test`,
    city: 'Krishnadham',
    playing_role: 'all_rounder',
    batting_style: 'right_handed',
    bowling_style: 'right_arm_medium',
    skill_level: 'advanced',
    photo_path: `registrations/${uid()}/photo.jpg`,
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

async function approvedEligiblePlayer(extra = {}) {
  const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload(extra)]));
  await asRegistration(async (c) => {
    await rpc(c, 'set_players_status', [[r.player_id], 'approved', null]);
    await rpc(c, 'set_players_eligibility', [[r.player_id], true]);
  });
  return r.player_id;
}

async function makeTeam(name, purse = 100000, extra = {}) {
  return asSuper(async (c) => {
    const short = name.replace(/[^A-Z]/g, '').slice(0, 4) || 'TM';
    const { rows } = await c.query(
      `insert into public.teams (name, short_name, slug, initial_purse, max_squad_size)
       values ($1, $2, $3, $4, $5) returning id`,
      [name, short + Math.floor(Math.random() * 9), name.toLowerCase().replace(/\s+/g, '-') + '-' + mobileCounter, purse, extra.max_squad_size ?? null],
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
    await expectError(asAnon((c) => rpc(c, 'check_registration_status', ['KPL27-0001', '9000000000', '2000-01-01'])), /permission denied/);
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
  test('rejects duplicate mobile, email and name + date of birth', async () => {
    const p = playerPayload();
    await asService((c) => rpc(c, 'submit_registration', [p]));
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ mobile: p.mobile })])), /KPL_DUPLICATE_MOBILE/);
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ email: p.email.toUpperCase() })])), /KPL_DUPLICATE_EMAIL/);
    await expectError(
      asService((c) => rpc(c, 'submit_registration', [playerPayload({ full_name: `  ${p.full_name.toLowerCase()} `, date_of_birth: p.date_of_birth })])),
      /KPL_DUPLICATE_PLAYER/,
    );
  });
  test('honours registration window and age limits', async () => {
    await asSuper((c) => c.query('update public.site_settings set registration_open = false'));
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload()])), /KPL_REGISTRATION_CLOSED/);
    await asSuper((c) => c.query('update public.site_settings set registration_open = true, min_age = 16'));
    await expectError(asService((c) => rpc(c, 'submit_registration', [playerPayload({ date_of_birth: '2015-01-01' })])), /KPL_AGE_OUT_OF_RANGE/);
    await asSuper((c) => c.query('update public.site_settings set min_age = null'));
  });
  test('status lookup requires ID, mobile and date of birth', async () => {
    const p = playerPayload();
    const r = await asService((c) => rpc(c, 'submit_registration', [p]));
    const ok = await asService((c) => rpc(c, 'check_registration_status', [r.registration_id.toLowerCase(), p.mobile, p.date_of_birth]));
    assert.equal(ok.status, 'submitted');
    assert.equal(ok.full_name, p.full_name);
    assert.equal(ok.mobile, undefined, 'mobile is never returned');
    const wrong = await asService((c) => rpc(c, 'check_registration_status', [r.registration_id, '9999999999', p.date_of_birth]));
    assert.equal(wrong, null);
  });
  test('registration IDs are permanent', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await expectError(asRegistration((c) => c.query(`update public.players set registration_id = 'KPL27-9999' where id = $1`, [r.player_id])), /permanent/);
  });
});

describe('role-based access', () => {
  test('content admins see no player data; registration admins do', async () => {
    const n = await asContent((c) => c.query('select count(*)::int as n from public.players').then((r) => r.rows[0].n));
    assert.equal(n, 0);
    const m = await asRegistration((c) => c.query('select count(*)::int as n from public.players').then((r) => r.rows[0].n));
    assert.ok(m > 0);
  });
  test('only reviewers can approve, and only approved players can become eligible', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
    await expectError(asAuction((c) => rpc(c, 'set_players_status', [[r.player_id], 'approved', null])), /KPL_FORBIDDEN/);
    await expectError(asRegistration((c) => rpc(c, 'set_players_eligibility', [[r.player_id], true])), /only approved/);
    await asRegistration((c) => rpc(c, 'set_players_status', [[r.player_id], 'approved', null]));
    await asRegistration((c) => rpc(c, 'set_players_eligibility', [[r.player_id], true]));
    await asRegistration((c) => rpc(c, 'set_players_status', [[r.player_id], 'rejected', 'Test']));
    const p = await asSuper((c) => c.query('select auction_eligible from public.players where id = $1', [r.player_id]).then((x) => x.rows[0]));
    assert.equal(p.auction_eligible, false, 'rejection removes eligibility');
    const hist = await asSuper((c) => c.query('select count(*)::int n from public.player_status_history where player_id = $1', [r.player_id]));
    assert.equal(hist.rows[0].n, 3);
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

  test('players must be approved and eligible to join the pool', async () => {
    const r = await asService((c) => rpc(c, 'submit_registration', [playerPayload()]));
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
      { registration_id: 'KPL27-0500', full_name: 'Imported One', date_of_birth: '1995-02-02', mobile: '8800000001', playing_role: 'batsman' },
      { full_name: 'Imported Two', date_of_birth: '1996-03-03', mobile: '8800000002', playing_role: 'bowler', bowling_style: 'left_arm_spin' },
      { full_name: 'Dup by mobile', date_of_birth: '1990-01-01', mobile: existing.mobile, playing_role: 'batsman' },
      { full_name: 'Bad role', date_of_birth: '1990-01-01', mobile: '8800000003', playing_role: 'captain' },
    ];
    const out = await asRegistration((c) => rpc(c, 'import_players', ['players.xlsx', JSON.stringify(rows), 'approved', true, false]));
    assert.equal(out.created, 2);
    assert.equal(out.skipped, 2);
    assert.match(JSON.stringify(out.errors), new RegExp(reg.registration_id));
    const p = await asSuper((c) => c.query(`select status, auction_eligible, source from public.players where registration_id = 'KPL27-0500'`).then((r) => r.rows[0]));
    assert.deepEqual(p, { status: 'approved', auction_eligible: true, source: 'import' });
  });
});

describe('admin views and pool tools', () => {
  test('admin_players is closed to the public and follows player permissions', async () => {
    await expectError(asAnon((c) => c.query('select * from public.admin_players limit 1')), /permission denied/);
    const content = await asContent((c) => c.query('select count(*)::int as n from public.admin_players').then((r) => r.rows[0].n));
    assert.equal(content, 0);
    const pid = await approvedEligiblePlayer();
    const row = await asRegistration((c) => c.query('select auction_status, age from public.admin_players where id = $1', [pid]).then((r) => r.rows[0]));
    assert.equal(row.auction_status, 'eligible');
    assert.ok(row.age > 0);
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
