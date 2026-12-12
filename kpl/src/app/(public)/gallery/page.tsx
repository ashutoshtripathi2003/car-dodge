import type { Metadata } from "next";
import Link from "next/link";
import { Images } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { EmptyState } from "@/components/ui/misc";
import { getAlbums } from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";

export const revalidate = 60;
export const metadata: Metadata = { title: "Gallery" };

export default async function GalleryPage() {
  const albums = await getAlbums();
  const categories = [...new Set(albums.map((a) => a.category))];
  return (
    <>
      <PageHero title="Gallery" intro="Photographs and videos from matches, the auction and tournament events." />
      <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        {albums.length === 0 ? (
          <EmptyState icon={<Images />} title="Albums coming soon">
            Photographs and highlights will be published throughout the season.
          </EmptyState>
        ) : (
          categories.map((cat) => (
            <section key={cat} className="mb-14">
              <h2 className="mb-5 font-display text-4xl font-bold">{cat}</h2>
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {albums
                  .filter((a) => a.category === cat)
                  .map((a) => (
                    <li key={a.id}>
                      <Link href={`/gallery/${a.slug}`} className="group block overflow-hidden rounded-2xl border border-line bg-night">
                        <div className="aspect-[4/3] overflow-hidden bg-night-2">
                          {a.cover_path ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={publicStorageUrl(a.cover_path)!} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                          ) : (
                            <div className="flex h-full items-center justify-center text-gold/50">
                              <Images className="size-10" aria-hidden />
                            </div>
                          )}
                        </div>
                        <div className="p-4">
                          <h3 className="font-semibold group-hover:text-gold-light">{a.title}</h3>
                          {a.event_date && <p className="text-sm text-steel">{formatDate(a.event_date)}</p>}
                        </div>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}
