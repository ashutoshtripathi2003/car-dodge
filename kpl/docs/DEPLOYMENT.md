# Deploying KPL 2027

The website runs on Netlify (or any host that runs Next.js 16, such as Vercel) and stores everything in one Supabase project: Postgres, Auth, Storage and Realtime. Every step below works in a phone browser set to "Desktop site". [BROWSER-SETUP.md](BROWSER-SETUP.md) is the same guide written as a checklist for Claude in Chrome. Plan for two Supabase projects:

- **Production**: real players, real auction.
- **Staging**: previews, testing, and the browser tests. Browser tests create data, so they must never run against production.

Allow about an hour for a first deployment.

## 1. Create the Supabase project

1. Create a project in the region closest to your players, for example Mumbai (`ap-south-1`).
2. The Free plan is enough to run KPL. Know its limits: 500 MB database, 1 GB file storage (photos are shrunk to a few hundred KB on the player's phone, so this holds over a thousand players), and **a free project pauses after a week with little activity**. Open the site the day before the auction and restore the project from the dashboard if it has paused. The Pro plan never pauses and adds daily backups, which is worth it for the auction season if the budget allows.
3. Save the database password in your password manager. It is not needed by the app.

## 2. Create the database

**From the dashboard (easiest, works on a phone).** Open `kpl/supabase/setup.sql` on GitHub, tap **Raw**, select all and copy. In Supabase open **SQL Editor → New query**, paste, and press **Run**. It takes a few seconds and should end with "Success. No rows returned". The file runs as one transaction: if it stops with an error nothing was changed, so fix the cause and run it again. Run it only once, on a new empty project.

**With the Supabase CLI instead** (from a computer):

```bash
cd kpl
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

**Later updates.** New database changes arrive as new files in `supabase/migrations`. Run only the new ones, oldest first, in the SQL Editor. Never run `setup.sql` again on a project that is already set up.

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

## 4. Put the website online with Netlify

The repository has a `netlify.toml` that tells Netlify the app is in the `kpl` folder, so there is little to choose.

1. Sign in at netlify.com with your GitHub account and choose **Add new project → Import an existing project → GitHub**. Pick the `car-dodge` repository and allow Netlify access to it.
2. Leave the build settings as Netlify reads them from `netlify.toml` (base directory `kpl`, build command `npm run build`). Choose the branch that holds the KPL code, normally `main`.
3. Before the first deploy, open **Add environment variables** (or later **Site configuration → Environment variables**) and add:

   | Variable | Where to find it | Mark as secret |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL | No |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same page, the **anon / publishable** key | No |
   | `SUPABASE_SERVICE_ROLE_KEY` | Same page, the **service_role / secret** key | **Yes** ("Contains secret values") |
   | `NEXT_PUBLIC_SITE_URL` | Your site address, e.g. `https://kpl2027.netlify.app` (update it if you add a domain) | No |

   Copy the keys straight from one tab to the other. Never paste them into a chat, an email or a document. Never give the service-role key a `NEXT_PUBLIC_` prefix: the app reads it only in server code, after a permission check.

4. Deploy. The first build takes a few minutes. Netlify gives you an address like `https://kpl2027.netlify.app`; you can rename it under **Site configuration → Change site name**, or add your own domain under **Domain management**. Then put the final address in `NEXT_PUBLIC_SITE_URL` and in Supabase → Authentication → URL Configuration → Site URL, and redeploy.

**Netlify free plan.** The free plan has 300 credits a month and the site pauses if they run out. Publishing a new version of the code uses 15 credits, but everyday work (players, payments, news, teams, settings and the auction) happens in the admin console and needs no publishing. Player photos load from Supabase (or Cloudflare R2), not Netlify. Check **Usage** in Netlify the week before the auction.

**If the build stops on "secrets scanning".** The three `NEXT_PUBLIC_` values are public by design and `netlify.toml` already tells the scanner to skip them. If the log names another variable, read which one: never skip `SUPABASE_SERVICE_ROLE_KEY`.

**Vercel instead.** Import the repository, set **Root Directory** to `kpl`, and add the same four variables (mark the service-role key **Sensitive**). Vercel's free Hobby plan is for non-commercial use only.

**A backup for auction day.** Set up a standby copy on Vercel and the laptop backup a week before the auction, as described in [BACKUP-PLAN.md](BACKUP-PLAN.md), with the auction-day checklist.

**Pushes that change only documentation are not built** (the `ignore` rule in `netlify.toml`), so they use no Netlify credits.

## File storage on Cloudflare R2 (optional)

Out of the box, player photos, documents and website media are kept in Supabase Storage (1 GB on the free plan). Cloudflare R2 gives 10 GB free with no charge for downloads, so the gallery, logos and the auction big screen never eat into a quota. The site works the same either way. Set it up when you like: files uploaded before the switch stay in Supabase and keep working.

How it stays private: player photos and documents go into a **private** bucket that nobody can open directly. The server checks the administrator's role and then hands out a link that expires (one minute for documents). Website media (logos, gallery, news pictures, the payment QR) go into a separate **public** bucket. Uploads go straight from the browser to R2 through a one-time upload address that fixes the file type and exact size, so a player cannot upload anything else. The R2 keys live only in Netlify's environment variables and are read only in server code.

1. **Create the account.** Sign up at dash.cloudflare.com and open **R2 Object Storage**. Cloudflare may ask for a card or PayPal before it turns R2 on, even for the free allowance. Nothing is charged while you stay under 10 GB stored and the free number of operations.
2. **Create two buckets** under **R2 → Create bucket**, location Automatic:
   - `kpl-private` for player files. Leave public access off.
   - `kpl-public` for website media.
3. **Make the public bucket readable.** Open `kpl-public` → **Settings → Public access**. Either connect your own domain (for example `media.yourdomain.in`, recommended) under **Custom Domains**, or turn on the **r2.dev subdomain** and copy the address it shows, like `https://pub-1234abcd.r2.dev`. Cloudflare rate-limits r2.dev and recommends a custom domain for a live site; r2.dev is fine to start with. Never turn on public access for `kpl-private`.
4. **Allow uploads from your site (CORS).** In **each** bucket open **Settings → CORS policy → Add CORS policy**, and paste this with your site address (add a second address, such as your Netlify one, if you use both):

   ```json
   [
     {
       "AllowedOrigins": ["https://kpl2027.netlify.app"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

5. **Create an API token.** **R2 → Manage R2 API Tokens → Create API token** (an Account API token). Permission **Object Read & Write**, and under **Specify bucket(s)** choose only `kpl-private` and `kpl-public`. Create it. Cloudflare shows the **Access Key ID** and **Secret Access Key** once: copy each straight into Netlify in the next step. Never paste them into a chat, an email or a document. The **Account ID** is on the R2 overview page.
6. **Add the variables in Netlify** (**Site configuration → Environment variables**):

   | Variable | Value | Mark as secret |
   | --- | --- | --- |
   | `R2_ACCOUNT_ID` | Account ID from the R2 overview page | No |
   | `R2_ACCESS_KEY_ID` | Access Key ID from step 5 | **Yes** |
   | `R2_SECRET_ACCESS_KEY` | Secret Access Key from step 5 | **Yes** |
   | `R2_PRIVATE_BUCKET` | `kpl-private` | No |
   | `R2_PUBLIC_BUCKET` | `kpl-public` | No |
   | `NEXT_PUBLIC_R2_PUBLIC_URL` | The address from step 3, without a slash at the end | No |

   R2 is used only when all six are set. Never give the two keys a `NEXT_PUBLIC_` prefix.
7. **Run the new SQL in Supabase.** Open `supabase/migrations/20261213000100_r2_storage.sql` on GitHub, choose **Raw**, copy everything, and run it in Supabase → SQL Editor. It lets the payment QR code be saved in R2. Running it twice does no harm.
8. **Redeploy.** Netlify → **Deploys → Trigger deploy → Deploy site**. `NEXT_PUBLIC_R2_PUBLIC_URL` is built into the page code, so the new variables apply only after a deploy.
9. **Test it.** Sign in as Super Admin and open **Settings → File storage**. It should say "New uploads are saved in Cloudflare R2". Choose **Test file storage**: it uploads a small file to each bucket, opens the public one from your browser, reads both back and deletes them. Each step that fails says what to fix (usually the CORS policy, the token's bucket list, or public access). If the panel lists missing variables, check their names and redeploy.
10. **Upload the payment QR code again** in Settings, so it is served from R2 too. Other existing pictures can stay where they are.

To go back to Supabase Storage, delete the six variables and redeploy. Files already uploaded to R2 stay in R2 and are not shown until the variables are put back, so move back only before the season starts.

## 5. Create the first Super Admin

**From a phone, in the Supabase dashboard.**

1. Authentication → Users → **Add user → Create new user**. Enter your email and a strong password (12 or more characters with upper case, lower case and a number) and tick **Auto Confirm User**.
2. SQL Editor → New query. Paste this, with your own email and name, and press Run:

   ```sql
   insert into public.admin_profiles (id, email, full_name, role, must_change_password)
   select id, email, 'Your Name', 'super_admin', true
   from auth.users where email = 'you@example.com';
   ```

   It should say "1 row". If it says "0 rows", the email does not match the user you created.

**From a computer,** run this instead (never from CI):

```bash
cd kpl
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> \
  npm run admin:create -- --email you@example.com --name "Your Name"
```

It prints a temporary password once. Either way, sign in at `/admin/login` and the console asks you to set your own password. Then:

1. Open **Account security** and set up two-step verification.
2. In **Settings → Administrator security**, turn on "Require two-step verification for every administrator". The console refuses this until your own account is enrolled, so you can't lock yourself out.
3. Add the other administrators in **Administrators**, each with the narrowest role that fits:
   - **Auction Admin**: runs the auction room and pool.
   - **Registration Admin**: reviews players and documents.
   - **Content Admin**: edits the website.

   Each person gets a one-time temporary password to pass on in person.
4. In **Settings → Registration and tournament rules**, upload the payment QR code from the committee's bank or UPI business app, check the fee and the number of teams, and choose **Save rules**. The UPI ID inside the QR code is read and filled in for you (it powers the one-tap pay button on phones); a QR code that is not a UPI payment code is refused. Until a QR code or UPI ID is saved, players see "QR code coming soon" and cannot submit.

## Daily check-in (keeps Supabase awake)

A free Supabase project pauses after about a week without visitors. A GitHub job, **Daily check-in** (`.github/workflows/keep-alive.yml`), opens `/api/public/health` on the site every morning at 08:47 India time. That reads one row from Supabase, which keeps the project awake, and checks that the website and Cloudflare R2 answer. The page shows only "ok" or "failed", never any keys.

Set it up once:

1. GitHub repository → **Settings → Secrets and variables → Actions → Variables** tab → **New repository variable**.
2. Name `KPL_SITE_URLS`, value the site address, for example `https://kpl2027.vercel.app`. To check the standby as well, put both addresses separated by a space.
3. **Actions → Daily check-in → Run workflow** to try it now. A green tick means all is well.

Set the variable in the original repository, not in a fork: the job skips itself in a fork.

If a check fails, the job turns red and GitHub emails the repository owner. Open the site address followed by `/api/public/health` to see which part failed. GitHub turns off scheduled jobs in a repository with no changes for 60 days; if that happens, **Actions** shows a button to turn it back on.

**If the site is built from a fork:** the automatic "Sync fork" job cannot copy changes to files in `.github/workflows` (GitHub only lets a person do that), so such an update makes it fail and email you. Open the fork on GitHub and press **Sync fork → Update branch** once; the automatic sync works again for later updates.

## Registration payments

Players pay the fee by UPI and type the 12-digit UPI reference number (UTR) from their payment app. A screenshot is optional. KPL is a friendly tournament, so there is no approval step: every player is registered and auction-ready the moment they submit the form. The payment shows "Payment to check" until an administrator confirms the money arrived; that check is a record for the committee and never holds a player back. Each UPI reference can be used once.

- **How players pay.** On a computer or a second phone they scan the QR code. On the same phone they tap **Save QR code** and scan it from the gallery in their UPI app, or copy the UPI ID and choose "Pay to UPI ID".
- **The "Pay ₹350 with a UPI app" button** appears on phones only when the uploaded QR is a **business (merchant) UPI QR**: one with a merchant code (`mc`, four digits other than 0000) inside. Small-merchant QR codes, such as Paytm for Business ones (UPI ID like `paytm.s1ab2cd@pty`), have no merchant code, and UPI apps answer "UPI ID not valid" to the button, so it stays hidden for them. Players still scan the QR, which works. The button opens the player's UPI app with the fee filled in. Settings shows "Business UPI QR" or "No merchant code in this QR" under the uploaded code. UPI apps decline website payment buttons for personal UPI IDs ("declined for security reasons", "bank's risk policy"), so the button stays hidden for a personal QR. If no UPI app opens (for example inside an in-app browser), the page tells the player to open it in Chrome or Safari, or to use Save QR code.
- **Use a business UPI ID** for the committee's bank account (Google Pay for Business, PhonePe Business, Paytm for Business, or a merchant ID from your bank). Upload its QR in **Settings → UPI payment** and save the rules. Some UPI apps limit or block payments to personal UPI IDs that are opened from a link or QR code, and the bank statement is cleaner.
- **Checking payments.** Open **Players → Check payments**. Download the account statement from net banking as Excel or CSV and upload it under **Match a bank statement**. Every 12-digit reference in the file is matched with waiting registrations, and lines where ₹350 is not found are flagged and left unticked. Confirm to mark the ticked payments received. The file is read in memory and not stored.
- **One at a time.** Each row on **Check payments** shows the player's photo, the UPI reference, the amount and the payment screenshot. Click a photo or screenshot to see it full size. Mark each payment **Received**, or **Issue** with a note saying what is wrong (for example "₹50 short"). The tabs at the top list payments waiting, with issues, received, paid offline, or everyone. The player's own page shows the same photo and screenshot.
- **Cash or bank transfer.** On the player's page, choose **Mark paid offline**. Players imported from a spreadsheet without a UPI reference are recorded as paid offline.
- **Jersey order.** In **Players → Export**, choose "Jersey order". It lists every active player with the name on the jersey and size, plus a size-totals sheet.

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
- Check **Settings → Auction rules**: timer, increments, squad sizes and purse. Bid increments are used in the auction room and on the big screen; the public website does not list them.

**Setting up the KPL draw**

New auctions use the **Category draw (KPL format)**. You can switch an auction to **Queue** under **Edit details** until it starts.

1. Under **Auctions and pool → Categories**, add each category (for example Black Horse) with its base price. Set **Maximum per team** to 1, or leave it empty: in a draw auction each team takes one player per category unless you set a different number.
2. Add players to the pool and choose their category. A player with no category is never drawn.

**Running the draw**

1. Press **Start auction**, then pick a category in the **Category on the board** row. The big screen shows that category's players, the base price, and the teams that still need a player from it.
2. Press **Draw a chit**. The server picks a player at random, and the big screen shuffles the names before showing who was drawn. The pick cannot be steered from the room.
3. Take bids as usual and press **Sell**. A team that already has its player from this category cannot bid again.
4. If nobody bids, press **Send to garage**. Garage players come back after everyone else in the category has been drawn, and you draw them again from the garage, round after round.
5. When one player and one team are left, the room shows **Give to (team) for (price)**. The price is the average of what the other teams paid at auction in this category, rounded to the rupee. You can change the price in the confirmation before giving the player.
6. When the category is complete, pick the next category.

If the room agrees that a team takes a garage player without bidding, use **Assign** next to that player on the category board. It asks for a team, a price and a reason, which goes in the audit log.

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
