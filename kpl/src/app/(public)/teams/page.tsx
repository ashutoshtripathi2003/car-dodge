import type { Metadata } from "next";
import Link from "next/link";
import { Shield } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { TeamCrest } from "@/components/public/team-crest";
import { EmptyState } from "@/components/ui/misc";
import { getAuctionSettingsPublic, getPage, getTeams } from "@/lib/public-data";
import { formatMoney } from "@/lib/format";

export const revalidate = 60;
export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const [teams, page, auction] = await Promise.all([getTeams(), getPage("team_info"), getAuctionSettingsPublic()]);
  return (
    <>
      <PageHero title={page?.title ?? "Teams"} intro={page?.body?.split("\n\n")[0] ?? "The franchises of KPL 2027."} />
      <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        {teams.length === 0 ? (
          <EmptyState icon={<Shield />} title="Franchises coming soon">
            The franchises will be announced ahead of the player auction.
          </EmptyState>
        ) : (
          <ul className="grid gap-5 md:grid-cols-2">
            {teams.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/teams/${t.slug}`}
                  className="group relative flex items-center gap-6 overflow-hidden rounded-2xl border border-line bg-night/60 p-6 transition hover:border-[var(--team)]"
                  style={{ "--team": t.primary_color } as React.CSSProperties}
                >
                  <span
                    className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full opacity-20 blur-2xl transition group-hover:opacity-40"
                    style={{ background: t.primary_color }}
                    aria-hidden
                  />
                  <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-20 text-2xl" />
                  <div className="relative min-w-0">
                    <h2 className="font-display text-3xl font-bold leading-tight">{t.name}</h2>
                    {t.owner_name && <p className="text-sm text-steel">Owned by {t.owner_name}</p>}
                    <p className="mt-2 text-sm text-mist">{t.squad_size} players signed</p>
                    {t.initial_purse !== null && t.purse_spent !== null && (
                      <p className="text-sm text-steel">{formatMoney(Number(t.initial_purse) - Number(t.purse_spent), auction?.currency_symbol)} purse remaining</p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
