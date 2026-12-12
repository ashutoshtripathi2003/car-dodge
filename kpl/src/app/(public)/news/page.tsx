import type { Metadata } from "next";
import Link from "next/link";
import { Newspaper } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";
import { getAnnouncements } from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { ANNOUNCEMENT_CATEGORIES, label } from "@/lib/labels";

export const revalidate = 60;
export const metadata: Metadata = { title: "News & updates" };

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams;
  const cat = ANNOUNCEMENT_CATEGORIES.find((c) => c === category);
  const news = await getAnnouncements(100, cat);
  return (
    <>
      <PageHero title="News & updates" intro="Official announcements: registration, the auction, match days and important notices." />
      <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
        <nav aria-label="Filter by category" className="mb-8 flex flex-wrap gap-2">
          <Link href="/news" className={cn("rounded-full border border-line px-4 py-1.5 text-sm", !cat ? "border-gold bg-gold/10 text-gold-light" : "text-mist hover:text-paper")}>
            All
          </Link>
          {ANNOUNCEMENT_CATEGORIES.map((c) => (
            <Link key={c} href={`/news?category=${c}`} className={cn("rounded-full border border-line px-4 py-1.5 text-sm", cat === c ? "border-gold bg-gold/10 text-gold-light" : "text-mist hover:text-paper")}>
              {label(c)}
            </Link>
          ))}
        </nav>
        {news.length === 0 ? (
          <EmptyState icon={<Newspaper />} title="No announcements yet">
            Check back soon for official updates from the organising committee.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {news.map((n) => (
              <li key={n.id}>
                <Link href={`/news/${n.slug}`} className="group grid gap-5 py-7 sm:grid-cols-[1fr_12rem]">
                  <div>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      {n.is_pinned && <Badge tone="gold">Pinned</Badge>}
                      <Badge tone={n.category === "notice" ? "ember" : "neutral"}>{label(n.category)}</Badge>
                      <time className="text-sm text-steel" dateTime={n.published_at ?? undefined}>{formatDate(n.published_at)}</time>
                    </div>
                    <h2 className="font-display text-3xl font-bold leading-tight group-hover:text-gold-light">{n.title}</h2>
                    {n.excerpt && <p className="mt-2 text-mist">{n.excerpt}</p>}
                  </div>
                  {n.cover_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={publicStorageUrl(n.cover_path)!} alt="" className="aspect-[4/3] w-full rounded-xl object-cover" loading="lazy" />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
