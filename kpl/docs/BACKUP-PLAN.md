# Backup plan: if Netlify stops

The website code runs on Netlify, but everything that matters lives in Supabase: players, payments, teams and the whole auction. So the site can run from somewhere else at any time and pick up exactly where it was, mid-auction included. Prepare both backups below **at least a week before the auction** and rehearse once. Nothing here is set up on the day.

| | Backup 1: Vercel | Backup 2: laptop at the venue |
| --- | --- | --- |
| What it is | A second copy of the site on Vercel's free plan | The site running on the committee laptop |
| Protects against | Netlify paused (credits) or down | Netlify **and** Vercel down |
| Needs | Internet | Internet for Supabase only |
| Players and public can use it | Yes, at the Vercel address | Only devices on the venue Wi-Fi |
| Switch time | Under a minute (open the other address) | Already running if started before the auction |

Neither protects against Supabase being down or no internet at the venue. For that, see "Paper fallback" at the end.

## Backup 1: a standby copy on Vercel (free)

Vercel builds the site again by itself every time the code changes on GitHub, so the standby stays up to date with no extra work.

1. Sign in at vercel.com with GitHub. **Add New → Project**, import the `car-dodge` repository.
2. **Root Directory**: `kpl`. Framework: Next.js (detected). Leave the build settings alone.
3. Under **Environment Variables**, add the same variables as in Netlify (Netlify → Site configuration → Environment variables):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (mark **Sensitive**);
   - `NEXT_PUBLIC_SITE_URL`: the Vercel address, for example `https://kpl2027.vercel.app` (fix it after the first deploy if the name differs);
   - if you use Cloudflare R2: the six `R2_` and `NEXT_PUBLIC_R2_PUBLIC_URL` variables (mark the two keys **Sensitive**).

   Copy values from one tab to the other. Never paste them into a chat or document.
4. **Deploy**. Note the address, for example `https://kpl2027.vercel.app`.
5. **Supabase → Authentication → URL Configuration → Redirect URLs**: add `https://kpl2027.vercel.app/**` (your address).
6. **Cloudflare R2** (if used): in both buckets, add the Vercel address to `AllowedOrigins` in the CORS policy, next to the Netlify one.
7. **Test it**: open the Vercel address, sign in to `/admin`, open the dashboard, the player list and **Settings → File storage → Test file storage**.

Vercel's free plan is meant for non-commercial use. As a standby that is rarely used it is a reasonable fit; if it becomes the main site, consider their paid plan.

**On the day, if Netlify stops:** open the Vercel address instead, on the control-room laptop and the big screen. Everything continues from the same database, including a running auction. Share the Vercel address with players on WhatsApp if the public site matters at that moment.

**With your own domain** (for example `kpl2027.in`) the address never changes: point the domain at Vercel in your domain settings and everyone keeps using the same address. Without one, people need the second address, so pin it in the committee WhatsApp group in advance.

## Backup 2: run the site on the committee laptop

This needs nothing from Netlify or Vercel. The laptop runs the site itself and talks to Supabase directly. Set it up on the laptop that runs the auction, and test it at home.

**Once, at home (about 20 minutes):**

1. Install **Node.js 22 LTS** from nodejs.org (the default installer).
2. On GitHub, open the repository → **Code → Download ZIP**, and unzip it. Open the `kpl` folder.
3. In the `kpl` folder, create a file named `.env.local` with the same values as Netlify:

   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

   Add the R2 variables too if you use R2. This file holds the secret key: keep it only on this laptop, never email or share it, and delete it after the season.
4. Open a terminal in the `kpl` folder (Windows: right-click the folder → Open in Terminal) and run:

   ```
   npm ci
   npm run build
   ```

**On auction day**, start it before the auction begins, even if Netlify is fine:

```
npm start
```

Then open `http://localhost:3000/admin` on the laptop. Leave the terminal window open; closing it stops the site. For the big screen, open the display page in a second window on the projector.

Other devices on the **same Wi-Fi** (a second admin's phone, a tablet) can use `http://<laptop's IP address>:3000`. On Windows, `ipconfig` shows the address (IPv4, like `192.168.1.20`). Allow Node.js through the firewall when Windows asks.

If the code changed since you downloaded it, download the ZIP again and repeat steps 3 and 4 at home a few days before the auction.

## Auction day checklist

**The day before**
- [ ] Open the live site, sign in and check the dashboard. On GitHub, **Actions → Daily check-in** shows a green tick for the last few days (it keeps Supabase from pausing; see Deployment).
- [ ] Netlify → **Usage**: enough credits left (each code update uses about 15). Do not merge code updates in the last few days unless needed.
- [ ] Open the Vercel address and sign in: it works.
- [ ] On the laptop: `npm start`, sign in at `http://localhost:3000/admin`: it works.
- [ ] Charge the laptop and a phone for a mobile hotspot (a second internet connection).

**On the morning**
- [ ] **Players → Export** the auction pool and the full player list as Excel. Print team purses and the category list.
- [ ] Start the laptop backup (`npm start`) and keep it open in a tab, even if you run the auction on Netlify.

**If the site stops during the auction**
1. Do not close the auction room. Switch the control laptop to the Vercel address or `http://localhost:3000` and sign in. The auction continues from the last bid, because it is stored in Supabase.
2. Switch the big screen to the same address.
3. Tell players and watchers the backup address if needed.

## Paper fallback

If Supabase or the internet is down, nothing online can run the auction. Continue on paper with the printed pool, categories and purses: auctioneer calls bids, a scorer writes each sale (player, team, price). Afterwards, an Auction Admin enters the results in the auction room, or marks them in the player records.

## What does not need a backup

- **Files**: player photos and documents live in Supabase Storage or Cloudflare R2, not on Netlify.
- **Data**: Supabase. On the free plan there are no automatic backups you can restore; for the auction month, Supabase Pro adds daily backups and never pauses.
