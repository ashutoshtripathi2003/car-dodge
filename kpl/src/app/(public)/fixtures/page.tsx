import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { FixtureRow } from "@/components/public/fixture-row";
import { EmptyState } from "@/components/ui/misc";
import { getFixtures, getSiteSettings } from "@/lib/public-data";
import { formatDate } from "@/lib/format";

export const revalidate = 60;
export const metadata: Metadata = { title: "Fixtures" };

export default async function FixturesPage() {
  const [fixtures, settings] = await Promise.all([getFixtures(), getSiteSettings()]);
  const upcoming = fixtures.filter((f) => !["completed", "abandoned"].includes(f.status));
  const byDay = new Map<string, typeof upcoming>();
  for (const f of upcoming) {
    const day = formatDate(f.starts_at, { weekday: "long" });
    byDay.set(day, [...(byDay.get(day) ?? []), f]);
  }
  return (
    <>
      <PageHero title="Fixtures" intro={`The KPL ${settings.season} match schedule. All times are Indian Standard Time.`} />
      <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        {upcoming.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title="Schedule coming soon">
            The fixture list is published after the player auction. The season opens on {formatDate(settings.tournament_starts_at)}.
          </EmptyState>
        ) : (
          <div className="space-y-10">
            {[...byDay.entries()].map(([day, list]) => (
              <section key={day}>
                <h2 className="mb-4 font-display text-3xl font-bold">{day}</h2>
                <div className="space-y-3">
                  {list.map((f) => (
                    <FixtureRow key={f.id} f={f} showResult={false} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
