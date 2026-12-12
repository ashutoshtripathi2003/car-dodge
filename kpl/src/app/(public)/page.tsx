import Link from "next/link";
import { CalendarDays, Gavel, MapPin, Trophy, Users } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Badge, LiveDot } from "@/components/ui/badge";
import { Countdown } from "@/components/public/countdown";
import { HeroHeadline } from "@/components/public/hero-headline";
import { StadiumBackdrop } from "@/components/public/stadium-backdrop";
import { Section, SectionTitle } from "@/components/public/section";
import { TeamCrest } from "@/components/public/team-crest";
import { PlayerAvatar } from "@/components/public/player-avatar";
import {
  getAnnouncements, getAuctionResults, getLiveAuction, getAuctionSettingsPublic, getPublicStats, getSiteSettings, getSponsors, getTeams,
  registrationIsOpen,
} from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";
import { signPaths } from "@/lib/storage";

export const revalidate = 60;

const JOURNEY = [
  { title: "Register", text: "Complete the four-step online form and receive your Registration ID instantly." },
  { title: "Verification", text: "The organising committee reviews every application and approves eligible players." },
  { title: "Auction", text: "Approved players enter the auction pool. Franchises bid live to build their squads." },
  { title: "Season", text: "Squads take the field from 23 January 2027 for the league and the playoffs." },
];

export default async function HomePage() {
  const [settings, stats, news, teams, sponsors, auctionSettings, results] = await Promise.all([
    getSiteSettings(),
    getPublicStats(),
    getAnnouncements(6),
    getTeams(),
    getSponsors(),
    getAuctionSettingsPublic(),
    getAuctionResults(),
  ]);
  const live = await getLiveAuction();
  const open = registrationIsOpen(settings);
  const featured = results
    .filter((r) => r.status === "sold")
    .sort((a, b) => Number(b.sold_price ?? 0) - Number(a.sold_price ?? 0))
    .slice(0, 6);
  const photos = await signPaths("player-photos", featured.map((f) => f.photo_path), 86400);
  const [lead, ...restNews] = news;

  return (
    <>
      {/* HERO */}
      <section className="relative isolate flex min-h-[100svh] flex-col justify-end overflow-hidden pt-24">
        <StadiumBackdrop imageUrl={publicStorageUrl(settings.hero_image_path)} />
        <div className="relative mx-auto w-full max-w-7xl px-4 pb-10 sm:px-6 sm:pb-14">
          {live && (
            <Link href="/auction" className="mb-6 inline-flex items-center gap-2 rounded-full border border-ember/50 bg-ember/10 px-4 py-1.5 text-sm font-semibold text-ember">
              <LiveDot /> Player auction live now{live.full_name ? `: ${live.full_name} on the block` : ""}
            </Link>
          )}
          <HeroHeadline text={settings.hero_headline} />
          <p className="mt-6 max-w-xl text-lg text-mist sm:text-xl">{settings.hero_subtext}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className={buttonClass("gold", "lg")}>
              {open ? "Register as a player" : "Registration details"}
            </Link>
            <Link href="/auction" className={buttonClass("outline", "lg")}>
              The player auction
            </Link>
          </div>

          <div className="mt-14 grid gap-8 border-t border-white/10 pt-8 lg:grid-cols-[auto_1fr] lg:items-end">
            <div>
              <p className="mb-3 flex items-center gap-2 text-sm text-mist">
                <CalendarDays className="size-4 text-gold" aria-hidden />
                First ball {formatDate(settings.tournament_starts_at, { weekday: "long" })} at {settings.venue}
              </p>
              <Countdown target={settings.tournament_starts_at} />
            </div>
            <dl className="grid grid-cols-3 gap-6 lg:justify-self-end">
              {[
                ["Players registered", stats.registrations],
                ["Approved", stats.approved],
                ["Franchises", stats.teams],
              ].map(([k, v]) => (
                <div key={k as string}>
                  <dt className="text-xs text-steel sm:text-sm">{k}</dt>
                  <dd className="font-display text-4xl font-extrabold tabular sm:text-5xl">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* NEWS */}
      <Section>
        <SectionTitle
          title="Latest from KPL"
          intro="Official announcements from the organising committee."
          action={
            <Link href="/news" className={buttonClass("outline", "md")}>
              All news & updates
            </Link>
          }
        />
        {news.length === 0 ? (
          <p className="text-steel">Announcements will appear here as the season approaches.</p>
        ) : (
          <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
            {lead && (
              <Link href={`/news/${lead.slug}`} className="group relative flex min-h-80 flex-col justify-end overflow-hidden rounded-2xl border border-line bg-night p-7">
                {lead.cover_path && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={publicStorageUrl(lead.cover_path)!} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40 transition duration-500 group-hover:scale-[1.03]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-transparent" />
                <div className="relative">
                  <div className="mb-3 flex items-center gap-2">
                    <Badge tone={lead.category === "notice" ? "ember" : "gold"}>{label(lead.category)}</Badge>
                    <span className="text-sm text-steel">{formatDate(lead.published_at)}</span>
                  </div>
                  <h3 className="font-display text-4xl font-bold leading-tight group-hover:text-gold-light">{lead.title}</h3>
                  {lead.excerpt && <p className="mt-2 max-w-lg text-mist">{lead.excerpt}</p>}
                </div>
              </Link>
            )}
            <ul className="divide-y divide-line border-y border-line">
              {restNews.map((n) => (
                <li key={n.id}>
                  <Link href={`/news/${n.slug}`} className="group grid grid-cols-[5.5rem_1fr] gap-4 py-5">
                    <span className="text-sm text-steel">{formatDate(n.published_at, { year: undefined })}</span>
                    <span>
                      <span className="block font-semibold leading-snug group-hover:text-gold-light">{n.title}</span>
                      <span className="mt-1 block text-sm text-steel">{label(n.category)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {/* REGISTRATION */}
      <div className="relative overflow-hidden border-y border-line bg-night">
        <div className="pointer-events-none absolute -left-40 top-0 size-[32rem] rounded-full bg-gold/10 blur-3xl" aria-hidden />
        <Section className="relative">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr] lg:items-center">
            <div>
              <h2 className="font-display text-6xl font-black leading-[0.9] sm:text-7xl">Your road to the auction starts here.</h2>
              <p className="mt-5 max-w-md text-mist">
                {open
                  ? `Registration is open${settings.registration_deadline ? ` until ${formatDateTime(settings.registration_deadline)}` : ""}. It takes about five minutes — keep a recent photograph ready.`
                  : "Registration is currently closed. Follow News & Updates for the next window."}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/register" className={buttonClass("gold", "lg")}>
                  {open ? "Start registration" : "Registration details"}
                </Link>
                <Link href="/register/status" className={buttonClass("ghost", "lg")}>
                  Check your status
                </Link>
              </div>
            </div>
            <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
              {JOURNEY.map((s, i) => (
                <li key={s.title} className="bg-ink/90 p-6">
                  <span className="font-display text-5xl font-black text-metal">{i + 1}</span>
                  <h3 className="mt-2 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1 text-sm text-steel">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </Section>
      </div>

      {/* AUCTION */}
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <div className="flex items-center gap-3">
              <Gavel className="size-8 text-gold" aria-hidden />
              {live ? <Badge tone="ember"><LiveDot /> Live now</Badge> : <Badge tone="gold">Player auction</Badge>}
            </div>
            <h2 className="mt-4 font-display text-5xl font-extrabold leading-[0.95] sm:text-6xl">Every franchise. One purse. No second chances.</h2>
            <p className="mt-4 max-w-lg text-mist">
              Approved players go under the hammer in a live auction run on this platform. Every bid is recorded and no team can spend beyond its purse.
            </p>
            <Link href="/auction" className={buttonClass("outline", "lg", "mt-8")}>
              How the auction works
            </Link>
          </div>
          <dl className="grid grid-cols-2 gap-px self-start overflow-hidden rounded-2xl border border-line bg-line">
            <Fact icon={<CalendarDays />} k="Auction date" v={settings.auction_date ? formatDateTime(settings.auction_date) : "To be announced"} />
            <Fact icon={<MapPin />} k="Venue" v={settings.auction_venue ?? "To be announced"} />
            <Fact icon={<Trophy />} k="Purse per team" v={auctionSettings ? formatMoney(auctionSettings.default_purse, auctionSettings.currency_symbol) : "—"} />
            <Fact icon={<Users />} k="Squad size" v={auctionSettings ? `${auctionSettings.min_squad_size}–${auctionSettings.max_squad_size} players` : "—"} />
          </dl>
        </div>
      </Section>

      {/* TEAMS */}
      {teams.length > 0 && (
        <div className="border-t border-line bg-[linear-gradient(180deg,#0a1330_0%,#04060c_100%)]">
          <Section>
            <SectionTitle
              title="The franchises"
              intro="Meet the teams competing for the KPL 2027 title."
              action={
                <Link href="/teams" className={buttonClass("outline", "md")}>
                  All teams
                </Link>
              }
            />
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {teams.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/teams/${t.slug}`}
                    className="group relative flex h-full flex-col items-start gap-5 overflow-hidden rounded-2xl border border-line bg-ink p-5 transition hover:border-[var(--team)]"
                    style={{ "--team": t.primary_color } as React.CSSProperties}
                  >
                    <span className="absolute inset-x-0 top-0 h-1" style={{ background: t.primary_color }} aria-hidden />
                    <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} />
                    <span>
                      <span className="block font-display text-2xl font-bold leading-tight">{t.name}</span>
                      <span className="mt-1 block text-sm text-steel">{t.squad_size} players signed</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {/* FEATURED PLAYERS */}
      {featured.length > 0 && (
        <Section>
          <SectionTitle title="Marquee signings" intro="The biggest buys from the KPL 2027 player auction." />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((p) => (
              <li key={p.lot_id} className="flex items-center gap-4 rounded-2xl border border-line bg-night/60 p-4">
                <PlayerAvatar name={p.full_name} url={p.photo_path ? photos[p.photo_path] : null} className="size-16" />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.full_name}</p>
                  <p className="text-sm text-steel">
                    {p.playing_role ? `${label(p.playing_role)} for ` : "Plays for "}
                    <span className="font-medium" style={{ color: p.team_color ?? undefined }}>
                      {p.team_name}
                    </span>
                  </p>
                  {p.sold_price !== null && <p className="font-display text-2xl font-bold text-gold-light tabular">{formatMoney(p.sold_price, auctionSettings?.currency_symbol)}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* TOURNAMENT INFO */}
      <div className="border-t border-line">
        <Section>
          <div className="grid gap-10 md:grid-cols-3">
            <InfoLink href="/about/format" title="Tournament format" text="Round-robin league followed by playoffs and the KPL 2027 Final." />
            <InfoLink href="/about/eligibility" title="Who can play" text="Eligibility criteria, documents and the verification process." />
            <InfoLink href="/about/rules" title="Rules & regulations" text="Playing conditions, squad rules and the code of conduct." />
          </div>
        </Section>
      </div>

      {/* SPONSORS */}
      {sponsors.length > 0 && (
        <div className="border-t border-line bg-night/50">
          <Section className="py-14 sm:py-16">
            <h2 className="text-center text-sm font-semibold text-steel">Sponsors & partners</h2>
            <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-12 gap-y-8">
              {sponsors.map((s) => {
                const logo = publicStorageUrl(s.logo_path);
                const inner = logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt={s.name} className="h-12 w-auto max-w-40 object-contain opacity-80 grayscale transition hover:opacity-100 hover:grayscale-0" />
                ) : (
                  <span className="font-display text-2xl font-bold text-mist">{s.name}</span>
                );
                return (
                  <li key={s.id} title={`${s.name} — ${label(s.tier)}`}>
                    {s.website_url ? (
                      <a href={s.website_url} target="_blank" rel="noopener noreferrer">
                        {inner}
                      </a>
                    ) : (
                      inner
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}

function Fact({ icon, k, v }: { icon: React.ReactNode; k: string; v: string }) {
  return (
    <div className="bg-night p-6">
      <dt className="flex items-center gap-2 text-sm text-steel [&>svg]:size-4 [&>svg]:text-gold">
        {icon}
        {k}
      </dt>
      <dd className="mt-2 font-display text-2xl font-bold leading-tight">{v}</dd>
    </div>
  );
}

function InfoLink({ href, title, text }: { href: string; title: string; text: string }) {
  return (
    <Link href={href} className="group block border-l-2 border-gold/40 pl-5 transition hover:border-gold">
      <h3 className="font-display text-3xl font-bold group-hover:text-gold-light">{title}</h3>
      <p className="mt-2 text-steel">{text}</p>
    </Link>
  );
}
