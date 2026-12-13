import { notFound } from "next/navigation";
import { PageHero } from "@/components/public/section";
import { RichText } from "@/components/ui/misc";
import { getPage, getSiteSettings } from "@/lib/public-data";
import { formatDate, formatDateTime } from "@/lib/format";

/** A page whose text the committee edits in Admin, Website pages. */
export async function ContentPage({ pageKey }: { pageKey: string }) {
  const [page, settings] = await Promise.all([getPage(pageKey), getSiteSettings()]);
  if (!page) notFound();
  const dates = [
    settings.registration_deadline && { label: "Registration closes", value: formatDateTime(settings.registration_deadline) },
    settings.auction_date && { label: "Player auction", value: formatDateTime(settings.auction_date) },
    settings.tournament_starts_at && { label: "First ball", value: formatDate(settings.tournament_starts_at, { weekday: "long" }) },
  ].filter(Boolean) as { label: string; value: string }[];
  return (
    <>
      <PageHero title={page.title} intro={page.subtitle} />
      <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        {pageKey === "important_dates" && dates.length > 0 && (
          <ol className="mb-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" style={{ "--n": dates.length } as React.CSSProperties}>
            {dates.map((d) => (
              <li key={d.label} className="bg-night p-6">
                <p className="text-sm text-steel">{d.label}</p>
                <p className="mt-2 font-display text-2xl font-bold leading-tight text-gold-light">{d.value}</p>
              </li>
            ))}
          </ol>
        )}
        <RichText text={page.body} className="text-lg" />
      </div>
    </>
  );
}
