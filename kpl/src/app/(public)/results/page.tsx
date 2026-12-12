import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { FixtureRow } from "@/components/public/fixture-row";
import { TeamCrest } from "@/components/public/team-crest";
import { EmptyState } from "@/components/ui/misc";
import { getFixtures, getPointsTable, getSiteSettings } from "@/lib/public-data";

export const revalidate = 60;
export const metadata: Metadata = { title: "Results & points table" };

export default async function ResultsPage() {
  const [fixtures, table, settings] = await Promise.all([getFixtures(), getPointsTable(), getSiteSettings()]);
  const results = fixtures.filter((f) => f.has_result || ["completed", "abandoned"].includes(f.status)).reverse();
  return (
    <>
      <PageHero title="Results" intro="Match results and the KPL 2027 points table." />
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-14 sm:px-6 xl:grid-cols-[1fr_28rem]">
        <section>
          <h2 className="mb-5 font-display text-4xl font-bold">Match results</h2>
          {results.length === 0 ? (
            <EmptyState icon={<Trophy />} title="No results yet">
              Results appear here as soon as each match is completed.
            </EmptyState>
          ) : (
            <div className="space-y-3">
              {results.map((f) => (
                <FixtureRow key={f.id} f={f} />
              ))}
            </div>
          )}
        </section>
        <section aria-labelledby="points-title" className="xl:sticky xl:top-24 xl:self-start">
          <h2 id="points-title" className="mb-5 font-display text-4xl font-bold">Points table</h2>
          {table.length === 0 ? (
            <p className="text-steel">The table appears once the teams are announced.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line">
              <table className="w-full min-w-[26rem] text-sm">
                <thead className="bg-night text-left text-xs text-steel">
                  <tr>
                    <th className="px-3 py-3 font-medium">#</th>
                    <th className="px-3 py-3 font-medium">Team</th>
                    <th className="px-2 py-3 text-center font-medium" title="Played">P</th>
                    <th className="px-2 py-3 text-center font-medium" title="Won">W</th>
                    <th className="px-2 py-3 text-center font-medium" title="Lost">L</th>
                    <th className="px-2 py-3 text-center font-medium" title="Tied / no result">T/NR</th>
                    <th className="px-2 py-3 text-right font-medium" title="Net run rate">NRR</th>
                    <th className="px-3 py-3 text-right font-medium">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular">
                  {table.map((r, i) => (
                    <tr key={r.team_id} className={i < 4 ? "bg-gold/[0.03]" : ""}>
                      <td className="px-3 py-3 text-steel">{i + 1}</td>
                      <td className="px-3 py-3">
                        <Link href={`/teams/${r.slug}`} className="flex items-center gap-2 font-semibold hover:text-gold-light">
                          <TeamCrest name={r.name} shortName={r.short_name} logoPath={r.logo_path} primary={r.primary_color} className="size-7 text-[0.6rem]" />
                          {r.short_name}
                        </Link>
                      </td>
                      <td className="px-2 py-3 text-center">{r.played}</td>
                      <td className="px-2 py-3 text-center">{r.won}</td>
                      <td className="px-2 py-3 text-center">{r.lost}</td>
                      <td className="px-2 py-3 text-center">{r.tied + r.no_result}</td>
                      <td className="px-2 py-3 text-right">{Number(r.net_run_rate) > 0 ? "+" : ""}{Number(r.net_run_rate).toFixed(3)}</td>
                      <td className="px-3 py-3 text-right font-display text-lg font-bold text-gold-light">{r.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-steel">
            Win {settings.points_for_win} points, tie {settings.points_for_tie}, no result {settings.points_for_no_result}. Teams level on points are separated by net run rate.
          </p>
        </section>
      </div>
    </>
  );
}
