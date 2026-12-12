import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { RichText } from "@/components/ui/misc";
import { getAnnouncement } from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { label } from "@/lib/labels";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await getAnnouncement((await params).slug);
  return { title: a?.title ?? "News", description: a?.excerpt ?? undefined };
}

export default async function NewsArticle({ params }: { params: Promise<{ slug: string }> }) {
  const a = await getAnnouncement((await params).slug);
  if (!a) notFound();
  const cover = publicStorageUrl(a.cover_path);
  return (
    <article className="pt-18">
      <header className="mx-auto max-w-3xl px-4 pt-14 sm:px-6">
        <Link href="/news" className="text-sm text-steel hover:text-paper">
          News & updates
        </Link>
        <div className="mt-5 flex items-center gap-2">
          <Badge tone={a.category === "notice" ? "ember" : "gold"}>{label(a.category)}</Badge>
          <time className="text-sm text-steel" dateTime={a.published_at ?? undefined}>{formatDate(a.published_at, { weekday: "long" })}</time>
        </div>
        <h1 className="mt-4 font-display text-5xl font-black leading-[0.95] sm:text-6xl">{a.title}</h1>
        {a.excerpt && <p className="mt-4 text-xl text-mist">{a.excerpt}</p>}
      </header>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="mx-auto mt-10 aspect-[21/9] w-full max-w-5xl object-cover sm:rounded-2xl" />
      )}
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <RichText text={a.body} className="text-lg" />
      </div>
    </article>
  );
}
