# KPL 2027 platform

The official platform for KPL 2027, the Krishnadham Premier League. It has four parts:

- **Public website.** League information, news, teams, fixtures, results, a gallery and contact. Every page is edited from the admin console.
- **Player registration.** A one-page form (name, flat number, name on jersey, T-shirt size, photo up to 10 MB) with a ₹350 UPI payment checked by its 12-digit reference number. There is no approval step: every player who registers is auction-ready. Players get a KPL27-0001 style ID, a PDF acknowledgement and a status check by ID and flat number.
- **Admin console.** A private, role-based console: player database, imports and exports, teams, content, settings, administrators and the audit log.
- **Live auction.** A server-authoritative bidding engine, an operator control room, a projector display and auction reports. Auctions run in the KPL category draw format (chits drawn at random per category, a garage for unsold players, and the last player going to the last team at the category's average price) or as a simple queue.

Built with Next.js (App Router), React, TypeScript, Tailwind CSS, Framer Motion, Supabase (Postgres, Auth, Storage, Realtime) and Recharts, with optional Cloudflare R2 for files (see docs/DEPLOYMENT.md). It deploys to Netlify (settings in `netlify.toml` at the repository root) or Vercel. For auction day, see [docs/BACKUP-PLAN.md](docs/BACKUP-PLAN.md): a Vercel standby and running the site from a laptop.

- Architecture and security model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Going live: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), or [docs/BROWSER-SETUP.md](docs/BROWSER-SETUP.md) to have Claude in Chrome do it with you

## Run it locally

You need Node.js 20.9 or later and a Supabase database with the migrations in `supabase/migrations` applied.

### Option 1: a hosted Supabase project

1. Create a development project in Supabase. Keep it separate from production.
2. Apply the migrations by following [Deployment](docs/DEPLOYMENT.md).
3. Copy `.env.example` to `.env.local` and fill it in.
4. Run `npm install`, then `npm run admin:create -- --email you@example.com --name "Your Name"`.
5. Run `npm run dev` and sign in at `http://localhost:3000/admin/login` with the temporary password printed in step 4. You will be asked to set your own password.

### Option 2: the Supabase CLI with Docker

```bash
npx supabase init         # once: adds supabase/config.toml, keeps the migrations
npx supabase start        # applies supabase/migrations on first start
npx supabase status       # prints the API URL, anon key and service-role key
```

Put those values into `.env.local`, then continue from step 4 of option 1.

### Option 3: without Docker

`scripts/local-stack/start.sh` starts PostgreSQL 16, Supabase Auth, PostgREST and a small gateway on port 54321 from plain binaries. Read the header of that script for the binaries it needs. Then:

```bash
npm run stack:start
npm run stack:stop
```

The gateway has no Realtime server. The auction room shows "Updating every 2 seconds" instead of "Live updates". This is the same fallback production uses if a Realtime connection drops.

The platform ships with no demo data. Create teams, news and fixtures from the console, or import players from a spreadsheet: open **Players**, then **Import**.

Players can submit the registration form once a Super Admin uploads the committee's payment QR code (or types a UPI ID) in **Settings → Registration and tournament rules**. Until then the form shows an empty "QR code coming soon" space and the submit button is off. The same section sets the fee (₹350 by default) and the number of teams (4 by default; the database refuses more active teams than this).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` / `npm run typecheck` | ESLint and TypeScript checks |
| `npm run test:db` | Database tests: RLS, permissions, registration rules, and the auction engine under concurrent bids |
| `npm run test:unit` | Quick tests of the UPI QR reading, and when the "Pay with a UPI app" button is offered |
| `npm run db:setup-sql` | Rebuild `supabase/setup.sql`, the single-paste database setup, after adding a migration. `test:db` fails if you forget |
| `npm run test:e2e` | Browser tests with Playwright |
| `npm run admin:create` | Create or promote a Super Admin. This is the only way to create the first administrator. |

## Tests

**Database tests** create a throwaway `kpl_test` database next to the one in `TEST_DATABASE_ADMIN_URL`, apply every migration and run 34 checks. The default URL is `postgres://postgres@127.0.0.1:54322/postgres`. Never point them at a hosted project.

```bash
TEST_DATABASE_ADMIN_URL=postgres://postgres@127.0.0.1:54322/postgres npm run test:db
```

**Browser tests** run against a running app. The admin and auction specs are skipped unless admin credentials are set.

```bash
E2E_BASE_URL=http://localhost:3000 \
E2E_ADMIN_EMAIL=owner@example.com E2E_ADMIN_PASSWORD='...' \
npm run test:e2e
```

The auction spec creates teams, players and a whole auction. **Never run the browser tests against production.** Use a local stack or a staging project.

Admin sign-in allows six attempts per email every 15 minutes. The tests sign in once and reuse that session from `playwright/.auth/`, so a normal run uses two attempts. If you hit the limit locally, wait 15 minutes or clear it:

```sql
delete from public.rate_limits where key like 'admin-login%';
```

## Project layout

```
src/app/(public)          public website and registration
src/app/admin/(console)   admin console; every page checks permissions on the server
src/app/admin/(display)   full-screen auction display for the projector
src/app/api               file exports and the public live-auction feed
src/lib                   Supabase clients, permissions, validation, exports
supabase/migrations       schema, RLS policies, auction engine, storage buckets
tests/db, tests/e2e       database and browser tests
```
