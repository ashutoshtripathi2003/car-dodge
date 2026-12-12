import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/public/section";
import { ABOUT_LINKS } from "@/components/public/nav-links";
import { RichText } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";
import { getPage, getSiteSettings } from "@/lib/public-data";
import { formatDate } from "@/lib/format";

export async function AboutPage({ pageKey, current }: { pageKey: string; current: string }) {
  const [page, settings] = await Promise.all([getPage(pageKey), getSiteSettings()]);
  if (!page) notFound();
  return (
    <>
      <PageHero title={page.title} intro={page.subtitle} />
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="About the tournament" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {ABOUT_LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={l.href === current ? "page" : undefined}
                  className={cn(
                    "block whitespace-nowrap rounded-lg px-3 py-2 text-sm text-steel hover:bg-white/5 hover:text-paper",
                    l.href === current && "bg-white/5 font-semibold text-gold-light",
                  )}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <article>
          <RichText text={page.body} className="text-lg" />
          {pageKey === "important_dates" && (
            <p className="mt-8 rounded-xl border border-gold/30 bg-gold/5 p-5 text-mist">
              Opening match: <strong className="text-paper">{formatDate(settings.tournament_starts_at, { weekday: "long" })}</strong> at {settings.venue}.
              {settings.registration_deadline && <> Registration closes on <strong className="text-paper">{formatDate(settings.registration_deadline)}</strong>.</>}
              {settings.auction_date && <> The player auction takes place on <strong className="text-paper">{formatDate(settings.auction_date)}</strong>.</>}
            </p>
          )}
          <p className="mt-10 text-xs text-steel">Last updated {formatDate(page.updated_at)}</p>
        </article>
      </div>
    </>
  );
}
