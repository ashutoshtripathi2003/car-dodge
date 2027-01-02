# KPL 2027 — Platform Architecture & Implementation Plan

Krishnadham Premier League 2027 runs on one integrated platform: one Next.js
application, one Supabase project (PostgreSQL + Auth + Storage + Realtime) and
one database that every module reads from and writes to.

```
                         ┌───────────────────────────────────────────────┐
  Visitors / players ───▶│  Next.js 16 (App Router) on Vercel             │
                         │                                               │
                         │  (public)  Home · About · Register · Teams ·   │
                         │            Auction · Fixtures · Results ·     │
                         │            News · Gallery · Contact           │
                         │                                               │
  Administrators ───────▶│  /admin    Control Centre (RBAC-protected)    │
                         │  /admin/auction/room/[id]  Live auction room  │
                         │                                               │
                         │  Server Actions + Route Handlers              │
                         │   · zod validation · rate limiting            │
                         │   · permission checks · exports/imports       │
                         └──────────────┬──────────────────┬─────────────┘
                                        │ anon / user JWT  │ service role (server only)
                                        ▼                  ▼
                         ┌───────────────────────────────────────────────┐
                         │ Supabase                                      │
                         │  PostgreSQL  ── RLS on every table            │
                         │     · SECURITY DEFINER RPCs for all auction   │
                         │       and registration state changes          │
                         │     · row locks + constraints for concurrency │
                         │  Auth        ── email/password, TOTP MFA,     │
                         │                 sign-ups disabled             │
                         │  Storage     ── private: player-photos,       │
                         │                 player-documents              │
                         │                 public:  public-media         │
                         │  Realtime    ── postgres_changes on auction   │
                         │                 tables (RLS-filtered)         │
                         └───────────────────────────────────────────────┘
```

## 1. Technology

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS v4, Framer Motion, Lucide icons |
| Charts | Recharts |
| Backend | Next.js Server Actions & Route Handlers; Postgres functions (RPC) for transactional logic |
| Database | Supabase PostgreSQL with Row Level Security |
| Auth | Supabase Auth (email + password, optional TOTP MFA), `@supabase/ssr` cookie sessions |
| Files | Supabase Storage, or Cloudflare R2 when its settings are present (`src/lib/r2.ts`). Uploads use signed upload URLs (bypasses the 4.5 MB Vercel body limit); R2 paths are stored with an `r2:` prefix |
| Realtime | Supabase Realtime `postgres_changes`, with automatic polling fallback |
| Exports | ExcelJS (.xlsx, also used for imports), CSV (RFC 4180), jsPDF + autotable (branded PDFs) |
| Deployment | Vercel (app) + Supabase hosted (backend) |

## 2. Security model

* **No public admin sign-up.** Supabase sign-ups are disabled. The first Super
  Admin is created by `npm run admin:create` (runs locally with the service
  role key). Further administrators are created by a Super Admin inside the
  Control Centre.
* **Server-authoritative RBAC.** Each admin has one role in `admin_profiles`.
  Roles map to permissions in `role_permissions`. The SQL function
  `has_permission('...')` is used by RLS policies *and* by every RPC, so a
  request crafted outside the UI is refused by the database itself. The UI
  only hides what the database would refuse anyway.
* **Public visitors never touch private tables.** `anon` has no `SELECT` on
  `players`, `player_documents`, `bids`, `team_contacts`, `audit_logs`, …
  Public pages read curated views (`public_*`) that expose only safe columns
  (name, role, styles, photo) of players who are in a squad.
* **Registration** goes through the `submit_registration` RPC, called only by
  the server (service role) after zod validation, rate limiting and upload
  verification. Duplicate prevention: unique (name, flat number), a unique
  12-digit UPI reference (UTR) and a unique client submission token
  (protects against double-clicks and retries).
* **Payments** are UPI transfers identified by their UTR. New registrations
  start as `payment_status = 'pending'`; only `review_players` can change it
  (`set_payment_status`, audited). The payment check is a record for the
  committee only: there is no approval step, and the player triggers keep
  every player `approved` and auction-eligible unless archived, whatever the
  payment shows. Bank statements are matched on the
  server and never stored. Payment screenshots sit in the private
  `player-documents` bucket; a Super Admin can delete them once the payment
  is checked (`delete_payment_screenshots`), and the server removes the files.
* **Squads on the big screen.** `auctions.display_view` is `live` or
  `squads`. Only `auction_show_squads()` changes it (needs `run_auction`; the
  auctions guard refuses direct updates), and it refuses while a player is
  live. A trigger on `auction_lots` sets it back to `live` whenever a player
  goes live, so a drawn player is never hidden. The big screen reads the
  squads with `get_auction_squads()`, which has the same access check as
  `get_auction_state()`.
* **Big screen sound.** The display plays no sound effects: SOLD and UNSOLD
  are shown on screen only. Optional background music can be uploaded in
  Settings: `auction_settings.display_sounds` maps the `music` slot to a file
  in `public-media` under `sounds/`, and the display shows a "Tap for sound"
  button only when music is set. Only `manage_settings` can change it (row
  policy), and a check constraint (`valid_display_sounds`) refuses unknown
  slots, other folders and non-audio extensions. Older slots from the removed
  garage scene (truck, horn, stamp, shutter_up, shutter_down) are still
  accepted by the constraint but never played.
* **Team limit.** `site_settings.max_teams` (default 4) is enforced by a
  trigger on `teams` under an advisory lock.
* **Status checks** need Registration ID **and** flat number; responses reveal
  only name, jersey name, size, registration and payment status, and dates.
  The flat number and UTR are never echoed.
* **Documents** live in private buckets. Admins receive short-lived signed URLs.
  With R2, player files go to a private bucket under `player-photos/` and
  `player-documents/`; the server signs a GET only after the same permission
  check (`view_players`, `review_players`), and signs each PUT with its exact
  content type and size. The R2 keys are server-only environment variables.
* **Audit log** (`audit_logs`) is append-only (a trigger blocks UPDATE/DELETE
  for every role). Every privileged RPC and server action writes to it.
* **Rate limiting** is stored in Postgres (`rate_limits` + `hit_rate_limit()`),
  so it works across serverless instances without extra infrastructure.
* **Sessions:** short-lived JWTs refreshed by `@supabase/ssr` in `proxy.ts`;
  an inactivity timeout signs admins out; optional TOTP MFA (AAL2) can be made
  mandatory for all administrators from Settings.
* **Secrets** only in environment variables. The service role key is imported
  only by `src/lib/supabase/admin.ts`, which is marked `server-only`.

### Roles and permissions

| Permission | Super | Auction | Registration | Content |
| --- | :-: | :-: | :-: | :-: |
| `manage_admins`, `manage_settings`, `view_audit` | ✔ | | | |
| `view_players` | ✔ | ✔ | ✔ | |
| `review_players` (payments/edit/notes/archive) | ✔ | | ✔ | |
| `export_players` | ✔ | | ✔ | |
| `manage_teams` | ✔ | | | |
| `manage_pool` (auction pool, categories) | ✔ | ✔ | | |
| `run_auction` (live controls) | ✔ | ✔ | | |
| `view_auction_reports` | ✔ | ✔ | | |
| `manage_content` (news, pages, fixtures, results, gallery, sponsors) | ✔ | | | ✔ |

## 3. Database (PostgreSQL)

```
auth.users 1─1 admin_profiles ─┐            role_permissions (role → permission)
                               └─ audit_logs (actor)

players 1─* player_documents          players 1─* player_notes
players 1─* player_status_history     (verification trail)
players 1─* auction_lots *─1 auctions        auction_lots *─1 player_categories
auction_lots 1─* bids *─1 teams              auctions 1─* auction_events
players 1─0..1 team_members *─1 teams        teams 1─1 team_contacts (private)
teams 1─* fixtures (team_a / team_b)         fixtures 1─0..1 match_results
gallery_albums 1─* gallery_items             announcements, sponsors, faqs,
site_settings (singleton) · auction_settings (singleton) · site_pages
rate_limits · import_batches
views: public_teams · public_squads · public_points_table · public_fixtures …
```

Key integrity rules enforced by the database:

* `players.registration_id` — unique, generated by trigger from a sequence and
  the configurable prefix (`KPL27-0001`). It is the permanent reference used
  by the auction, exports and imports.
* `auction_lots`: one lot per player per auction; partial unique index
  “a player can be *sold* at most once across all auctions”.
* `team_members.player_id` unique — a player belongs to one squad.
* `teams.purse_spent <= teams.initial_purse` CHECK — a team can never overspend.
* `bids`: unique (lot, round, amount) for active bids — no duplicate bids.

### Auction engine (server-authoritative)

All state changes are `SECURITY DEFINER` functions that check
`has_permission('run_auction')`, take `SELECT … FOR UPDATE` row locks on the
auction, lot and team, validate, mutate and write `auction_events` +
`audit_logs` inside one transaction.

| RPC | Effect |
| --- | --- |
| `auction_start / pause / resume / end` | Status machine `scheduled → live ⇄ paused → completed`; pause stores remaining timer |
| `auction_open_lot`, `auction_next_lot`, `auction_previous_lot` | Move the spotlight; refuses while the current lot has active bids |
| `auction_place_bid(lot, team, amount, expected_bid)` | Validates live state, timer, min increment (rule table), purse incl. reserve for remaining minimum slots, squad size, category caps, same-team re-bid and stale `expected_bid` (optimistic concurrency); resets the timer |
| `auction_cancel_last_bid(lot, reason)` | Marks latest bid cancelled, restores previous |
| `auction_confirm_sale(lot)` | Sells to highest bidder: lot → sold, team purse/slots updated, squad row inserted — atomically |
| `auction_mark_unsold`, `auction_withdraw_lot`, `auction_reauction_lot` | Lot life-cycle; re-auction increments `round` and re-queues |
| `auction_reverse_sale(lot, reason)` | Super Admin only: refunds purse and removes the squad entry |
| `auction_reset_timer(lot)` | Re-opens the clock |
| `get_auction_state(auction)` | One JSON snapshot for the control room/broadcast screen |

The countdown deadline (`timer_ends_at`) lives in the database; clients only
render it. Bids after the deadline, while paused, or after the auction ends are
rejected by the database.

## 4. Data flow

```
/register (4 steps) ──► signed uploads to private Storage
        │
        ▼  server action: zod → rate limit → verify uploads → submit_registration()
players (auction-ready at once, KPL27-xxxx)  ──► acknowledgement PDF
        │
        ▼  Registration Admin: check the payment (received / issue / paid offline)
Auction pool (auction_lots: category, base price, sequence) ◄── Excel/CSV import (column mapping + validation)
        │
        ▼  Live auction room (realtime)
SOLD → team_members + team purse     UNSOLD → re-auction / withdraw
        │
        ▼
Reports (xlsx / csv / pdf) · public team pages · squad exports
```

## 5. Application map

```
src/app
├─ (public)/            home, about/[section], register, register/status, teams, teams/[slug],
│                       auction, fixtures, results, news, news/[slug], gallery, gallery/[slug], contact
├─ admin/login          email + password (+ MFA challenge)
├─ admin/(console)/     dashboard, players, players/[id], players/import, teams, teams/[id],
│                       auction, auction/[id] (pool), auction/settings, reports,
│                       content/{news,pages,faqs,sponsors,site}, fixtures, gallery,
│                       admins, audit, account
├─ admin/auction/room/[id]   full-screen control room / broadcast mode
└─ api/                 exports (players, player profile, auction reports, squads), import parsing
supabase/migrations     schema, RLS, functions, storage, seed-safe defaults
supabase/seed.dev.sql   clearly-marked development sample data (never run in production)
scripts/                create-super-admin, local dev stack
tests/                  database tests (RLS, auction, concurrency) and Playwright E2E
```

## 6. Delivery phases

1. **Foundation** — schema, RLS, auth, RBAC, design system, public website.
2. **Registration** — multi-step form, uploads, IDs, verification, player database, exports.
3. **Auction** — teams, pool, settings, control room, realtime bidding, purse logic, sold/unsold.
4. **Tournament** — fixtures, results, points table (computed view), news, gallery, team pages.
5. **Finalisation** — DB tests (RLS + concurrency), E2E tests, responsiveness, deployment guide.

## 7. Backups & reliability

* Supabase daily backups (Pro: PITR recommended for auction day).
* A `pg_dump` before and after the auction (see `docs/DEPLOYMENT.md`).
* Auction tables are kept after an auction ends, so completed auctions stay queryable and exportable. The one exception is the Super Admin "Delete auction" button (`auction_delete`), meant for test runs: it undoes the auction (squads, purses, captain, bids, pool, log) and writes an audit entry. It is refused while the auction is live.
* Realtime disconnects fall back to 2-second polling automatically; the control
  room shows a connection indicator.
