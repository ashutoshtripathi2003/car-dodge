import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { LiveDot } from "@/components/ui/badge";
import { Countdown } from "@/components/public/countdown";
import { HeroHeadline } from "@/components/public/hero-headline";
import { StadiumBackdrop } from "@/components/public/stadium-backdrop";
import { Section, SectionTitle } from "@/components/public/section";
import { TeamCrest } from "@/components/public/team-crest";
import { PlayerAvatar } from "@/components/public/player-avatar";
import {
  getAuctionResults, getLiveAuction, getAuctionSettingsPublic, getPublicStats, getSiteSettings, getSponsors, getTeams,
  registrationIsOpen,
} from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";
import { formatDate, formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";
import { signPaths } from "@/lib/storage";

export const revalidate = 60;

export default async function HomePage() {
  const [settings, stats, teams, sponsors, auctionSettings, results] = await Promise.all([
    getSiteSettings(),
    getPublicStats(),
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
  const dates = [
    settings.registration_deadline && { k: "Registration closes", v: formatDate(settings.registration_deadline, { weekday: "short" }) },
    settings.auction_date && { k: "Player auction", v: formatDate(settings.auction_date, { weekday: "short" }) },
    settings.tournament_starts_at && { k: "League starts", v: formatDate(settings.tournament_starts_at, { weekday: "short" }) },
  ].filter(Boolean) as { k: string; v: string }[];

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
              {open ? "Register now" : "Registration details"}
            </Link>
            <Link href="/rules" className={buttonClass("outline", "lg")}>
              Rules
            </Link>
          </div>

          <div className="mt-14 grid gap-8 border-t border-white/10 pt-8 lg:grid-cols-[auto_1fr] lg:items-end">
            <div>
              <p className="mb-3 flex items-center gap-2 text-sm text-mist">
                <CalendarDays className="size-4 text-gold" aria-hidden />
                League starts {formatDate(settings.tournament_starts_at, { weekday: "long" })}
              </p>
              <Countdown target={settings.tournament_starts_at} />
            </div>
            <dl className="grid grid-cols-2 gap-10 lg:justify-self-end">
              {([
                ["Players registered", stats.registrations],
                ...(stats.teams > 0 ? [["Teams", stats.teams]] : []),
              ] as [string, number][]).map(([k, v]) => (
                <div key={k as string}>
                  <dt className="text-xs text-steel sm:text-sm">{k}</dt>
                  <dd className="font-display text-4xl font-extrabold tabular sm:text-5xl">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* KEY DATES */}
      {dates.length > 0 && (
        <Section className="py-14 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-display text-4xl font-extrabold sm:text-5xl">Key dates</h2>
            <Link href="/important-dates" className="text-sm font-semibold text-gold-light underline-offset-4 hover:underline">All important dates</Link>
          </div>
          <ol className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" style={{ "--n": dates.length } as React.CSSProperties}>
            {dates.map((d) => (
              <li key={d.k} className="bg-night p-7">
                <p className="text-sm text-steel">{d.k}</p>
                <p className="mt-2 font-display text-3xl font-black leading-tight text-metal">{d.v}</p>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {/* TEAMS */}
      {teams.length > 0 && (
        <div className="border-t border-line bg-[linear-gradient(180deg,#0a1330_0%,#04060c_100%)]">
          <Section>
            <SectionTitle
              title="The teams"
              intro="The teams playing KPL 2027."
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
          <SectionTitle title="Top buys" intro="The highest bids at the KPL 2027 player auction." />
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
