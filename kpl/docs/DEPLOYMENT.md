# Deploying KPL 2027

The app runs on Vercel and stores everything in one Supabase project: Postgres, Auth, Storage and Realtime. Plan for two Supabase projects:

- **Production**: real players, real auction.
- **Staging**: previews, testing, and the browser tests. Browser tests create data, so they must never run against production.

Allow about an hour for a first deployment.

## 1. Create the Supabase project

1. Create a project in the region closest to your players, for example Mumbai (`ap-south-1`).
2. Choose the Pro plan for the auction season. It adds daily backups and point-in-time recovery, which you want on auction day.
3. Save the database password in your password manager. It is not needed by the app.

## 2. Apply the database migrations

The files in `supabase/migrations` create the schema, the security policies, the auction engine and the storage buckets. Apply all of them, in file-name order.

**With the Supabase CLI (recommended)**

```bash
cd kpl
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**From the dashboard instead.** Open the SQL editor and run each file, oldest first, from `20261212000100_foundation.sql` to `20261212001000_payment_qr.sql`. Run each file once, and run it whole.

Then check three things:

- **Storage.** Under Storage, the buckets `player-photos` and `player-documents` must be marked private, and `public-media` public.
- **Realtime.** Under Database → Publications, `supabase_realtime` must include `auctions`, `auction_lots`, `bids`, `auction_events` and `teams`. If any are missing, run:

  ```sql
  alter publication supabase_realtime add table public.auctions, public.auction_lots,
    public.bids, public.auction_events, public.teams;
  ```

- **Row-level security.** Under the Table editor, every table in the `public` schema shows RLS enabled.

The migrations were tested on PostgreSQL 16 with the Supabase Auth and Storage schemas. Run them on staging first, and only then on production.

## 3. Configure Supabase Auth

Under Authentication:

| Setting | Value | Why |
| --- | --- | --- |
| Allow new users to sign up | **Off** | There is no public sign-up. Administrators are created only from the console or `npm run admin:create`. |
| Email provider | On | Admins sign in with email and password. Accounts are created already confirmed. |
| Multi-factor authentication: TOTP | **On** | Admins enrol an authenticator app on the Account security page. |
| Minimum password length | 12 | Matches the app's own password rules. |
| Leaked password protection | On (Pro) | Rejects passwords found in known breaches. |
| Site URL | Your production URL | Used by Supabase in links. |

You don't need custom SMTP: there is no email sign-up or self-service password reset. A Super Admin resets passwords from **Administrators**.

## 4. Deploy to Vercel

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `kpl`. The framework preset is detected as Next.js.
3. Add these environment variables:

   | Variable | Where to find it | Environments |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | All |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same page, the anon (publishable) key | All |
   | `SUPABASE_SERVICE_ROLE_KEY` | Same page, the service-role (secret) key | All, marked **Sensitive** |
   | `NEXT_PUBLIC_SITE_URL` | Your public URL, e.g. `https://kpl2027.in` | All |

   Point Preview environments at the **staging** project, not production.

   Never give the service-role key a `NEXT_PUBLIC_` prefix. The app reads it only in server code, after a permission check, to create admin accounts and sign private file URLs.

4. Deploy, then add your domain under Settings → Domains.

## 5. Create the first Super Admin

Run this from a trusted computer, never from CI:

```bash
cd kpl
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> \
  npm run admin:create -- --email you@example.com --name "Your Name"
```

It prints a temporary password once. Sign in at `/admin/login` and the console asks you to set your own password. Then:

1. Open **Account security** and set up two-step verification.
2. In **Settings → Administrator security**, turn on "Require two-step verification for every administrator". The console refuses this until your own account is enrolled, so you can't lock yourself out.
3. Add the other administrators in **Administrators**, each with the narrowest role that fits:
   - **Auction Admin**: runs the auction room and pool.
   - **Registration Admin**: reviews players and documents.
   - **Content Admin**: edits the website.

   Each person gets a one-time temporary password to pass on in person.
4. In **Settings → Registration and tournament rules**, upload the payment QR code from the committee's bank or UPI business app, check the fee and the number of teams, and choose **Save rules**. The UPI ID inside the QR code is read and filled in for you (it powers the one-tap pay button on phones); a QR code that is not a UPI payment code is refused. Until a QR code or UPI ID is saved, players see "QR code coming soon" and cannot submit.

## Registration payments

Players pay the fee by UPI (QR code, or the "Pay with a UPI app" button on phones) and type the 12-digit UPI reference number (UTR) from their payment app. A screenshot is optional. Every registration waits as "Payment to check" until an administrator confirms the money arrived, and the database refuses to approve a player whose payment is not verified or recorded as paid offline. Each UPI reference can be used once.

- **Use a business UPI ID** for the committee's bank account (a current account, or a merchant ID from your bank or a UPI business app). Some UPI apps limit or block payments to personal UPI IDs that are opened from a link or QR code, and the bank statement is cleaner.
- **Checking payments.** Open **Players → Check payments**. Download the account statement from net banking as Excel or CSV and upload it under **Match a bank statement**. Every 12-digit reference in the file is matched with waiting registrations, and lines where ₹350 is not found are flagged and left unticked. Confirm to verify the ticked payments. The file is read in memory and not stored.
- **One at a time.** Each waiting payment can also be verified, or marked "not found" with a message the player sees on their status page.
- **Cash or bank transfer.** On the player's page, choose **Mark paid offline**. Players imported from a spreadsheet without a UPI reference are recorded as paid offline.
- **Jersey order.** In **Players → Export**, choose "Jersey order". It lists approved players with the name on the jersey and size, plus a size-totals sheet.

## 6. Check the live site

Work through this list once after every first deployment:

- [ ] The home page shows the hero and the countdown.
- [ ] `/admin/signup` redirects to the sign-in page. There is no way to create an account.
- [ ] In a private window, `/admin`, `/admin/auction` and `/api/admin/players/export?preset=all&format=csv` redirect to sign-in or return 401.
- [ ] Submit a test registration on **staging** with a real ₹1 UPI payment (set the fee to 1 first), download the acknowledgement, check its status, then match it on **Check payments** with that day's bank statement. Set the fee back afterwards.
- [ ] Open a player's document from the admin console and copy its address. Open that address in a private window more than a minute later: it must be refused.
- [ ] The audit log shows your sign-in.

Then run the browser tests against staging. See the README.

## Auction day

**The day before**
- Do a full rehearsal on staging with the real teams, pool and projector.
- Check **Settings → Auction rules**: timer, increments, squad sizes and purse.

**Backups**

Take a backup just before the auction starts and again just after it ends. Use the database connection string from Supabase → Project Settings → Database:

```bash
pg_dump "$DATABASE_URL" --no-owner --format=custom --file=kpl-before-auction.dump
```

Completed auctions are never deleted, so results stay in the reports and exports afterwards.

**Projector**
- On the projector computer, sign in as an Auction Admin, open the auction and choose **Big screen**.
- Press the full-screen button. The big screen has no controls, so it can stay signed in all day.
- The display never shows flat numbers, payment details or other private fields.

**Connection**
- The control room shows "Live updates" while Realtime is connected.
- If Realtime drops, the room switches to "Updating every 2 seconds" automatically, and you can carry on.
- If the room shows "Connection lost, retrying", check the venue network before taking more bids.

**Mistakes**
- Use **Undo last bid** while the lot is open.
- After a sale, use **Reverse sale** in Reports. It refunds the team's purse and moves the player to the unsold list, so they can be auctioned again.
- Both ask for a reason and are written to the audit log.

## Known limitations

- **PDF character set.** PDF exports use standard PDF fonts, which cover Latin characters only. Amounts in rupees print as "Rs", and names in Devanagari or other non-Latin scripts do not print correctly in PDFs. XLSX and CSV exports keep every character.
- **Signed file links.** Private files are served through signed links that expire: documents after 1 minute, photos on a player's profile after 15 minutes, photos in the auction room after an hour. A page left open longer than that needs a refresh before photos reload.
- **Sign-in rate limit.** Admin sign-in allows 20 attempts per IP address and 6 per email address every 15 minutes. Staff behind one shared venue connection share the IP limit.
