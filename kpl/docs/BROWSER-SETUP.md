# Setting up KPL 2027 with Claude in Chrome

This is [DEPLOYMENT.md](DEPLOYMENT.md) written as a checklist that Claude in Chrome can follow in your own Chrome on a computer, while you watch. To start, open Claude with the Claude in Chrome extension and say:

> Set up the KPL 2027 website by following `kpl/docs/BROWSER-SETUP.md` in my GitHub repository `car-dodge`. Ask me before each step that creates something.

Before you start, sign in yourself in that Chrome to **GitHub**, **Supabase** and **Netlify** (Netlify can use "Sign in with GitHub"). Allow the extension on github.com, supabase.com and netlify.com when it asks.

## Rules for Claude

- **The person types every password and two-step code.** Never choose, type, read out or store a password for them. Ask them to type it, then continue.
- **Keys never go into the chat.** Supabase API keys are moved from the Supabase tab to the Netlify tab with the page's own **Copy** buttons and paste (Ctrl+V or Cmd+V). Do not repeat, summarise, screenshot-describe or write down any key, even partly. Refer to them only by name.
- **Ask before anything that creates, deletes or costs money**: creating a project, running SQL, deploying, choosing a paid plan. The free plans are enough; never pick a paid plan unless the person says so.
- **Stop and ask** if a page looks different from these steps, a step fails twice, or anything asks for payment details.
- Work in new tabs and leave the person's own tabs alone.

## Step 1. Create the Supabase project

1. Go to supabase.com/dashboard and choose **New project** in the person's organisation.
2. Name: `kpl-2027`. Region: **Mumbai (ap-south-1)** unless the person chooses another. Plan: **Free**.
3. Database password: ask the person to type a strong one into the field and save it in their password manager. It is not needed later by the website.
4. Create the project and wait until the dashboard says it is ready (a minute or two).

Check: the project dashboard opens without a "setting up" banner.

## Step 2. Create the database

1. In a new tab open the repository on GitHub, go to `kpl/supabase/setup.sql` on the `main` branch, and click the **Copy raw file** button (two overlapping squares, top right of the file).
2. In Supabase open **SQL Editor → New query**, click in the editor and paste.
3. Confirm with the person, then press **Run**.

Check: the result says "Success. No rows returned". If it shows an error, nothing was changed: report the error message to the person and stop. Run this file only once.

Then check, and report each as OK or not:
- **Storage**: buckets `player-photos` and `player-documents` are private, `public-media` is public.
- **Database → Publications → supabase_realtime** includes `auctions`, `auction_lots`, `bids`, `auction_events` and `teams`. If any are missing, run:
  ```sql
  alter publication supabase_realtime add table public.auctions, public.auction_lots,
    public.bids, public.auction_events, public.teams;
  ```

## Step 3. Lock down sign-in

In **Authentication**:
- **Sign In / Providers**: turn **Allow new users to sign up** off. Keep Email on.
- **Multi-factor**: TOTP (authenticator app) on.
- Passwords: minimum length 12, if the setting is shown.

Check: sign-ups are off. This is what keeps the admin area private: there is no public way to create an account.

## Step 4. Create the first Super Admin

1. **Authentication → Users → Add user → Create new user.** Ask the person for the email to use and ask them to type the password themselves (12+ characters, upper and lower case and a number). Tick **Auto Confirm User**. Create.
2. **SQL Editor → New query.** Paste this, replacing the email and name with the person's, and run it:
   ```sql
   insert into public.admin_profiles (id, email, full_name, role, must_change_password)
   select id, email, 'Their Name', 'super_admin', true
   from auth.users where email = 'their@email.com';
   ```

Check: the result says 1 row. If 0 rows, the email does not match the user from step 4.1.

## Step 5. Put the website online with Netlify

1. Go to app.netlify.com → **Add new project → Import an existing project → GitHub** and pick `car-dodge`. If Netlify asks for access to the repository, let the person approve it on GitHub.
2. Branch: `main`. Leave the build settings as Netlify fills them from `netlify.toml` (base directory `kpl`).
3. Open **Add environment variables** and add these four. For each key, open Supabase → **Project Settings → API** (or **API Keys**) in the other tab, click that key's **Copy** button, and paste it into Netlify:

   | Key | Value | Secret? |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL | No |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key | No |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret key | **Yes**: tick "Contains secret values" |
   | `NEXT_PUBLIC_SITE_URL` | for now `https://<site-name>.netlify.app` | No |

4. Confirm with the person, then **Deploy**. Wait for "Published" (a few minutes). If the build fails, open the log, report the last error lines (never any key values) and stop.
5. Ask the person what the site name should be (for example `kpl2027`) and set it under **Site configuration → Change site name**. Update `NEXT_PUBLIC_SITE_URL` to the final address and choose **Deploys → Trigger deploy → Deploy site**.
6. In Supabase → **Authentication → URL Configuration**, set **Site URL** to the same address.

## Step 6. Check the live site

Open the site address and check, reporting each as OK or not:
- [ ] The home page shows the KPL hero and countdown.
- [ ] `/register` shows the form with "QR code coming soon" in the payment section.
- [ ] `/admin/signup` ends up on the sign-in page.
- [ ] In a private (incognito) window, `/admin` goes to the sign-in page.
- [ ] The person signs in at `/admin/login` with their email and password and is asked to choose a new password. They type it themselves.

## Step 7. Hand over to the person

These are the person's to do in the admin console, with Claude's help if they ask:
- **Account security**: set up two-step verification. Then **Settings → Administrator security**: require it for everyone.
- **Settings → Registration and tournament rules**: upload the payment QR code, check the fee (₹350) and teams (4), save.
- **Settings → Website**: logo, opening match date, venue, contact details.
- **Teams**: add the four teams. **Administrators**: add the other organisers with their roles.
- A ₹1 test registration (set the fee to 1, register, pay, match it on **Players → Check payments**, then set the fee back to 350).
