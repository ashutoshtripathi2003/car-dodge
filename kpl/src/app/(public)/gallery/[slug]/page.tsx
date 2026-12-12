import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAlbum } from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await getAlbum((await params).slug);
  return { title: a?.title ?? "Gallery" };
}

function youtubeEmbed(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}

export default async function AlbumPage({ params }: { params: Promise<{ slug: string }> }) {
  const album = await getAlbum((await params).slug);
  if (!album) notFound();
  const items = [...album.gallery_items].sort((a, b) => a.sort_order - b.sort_order);
  return (
    <div className="pt-18">
      <div className="mx-auto max-w-7xl px-4 pb-6 pt-14 sm:px-6">
        <Link href="/gallery" className="text-sm text-steel hover:text-paper">
          Gallery
        </Link>
        <h1 className="mt-3 font-display text-6xl font-black leading-none">{album.title}</h1>
        <p className="mt-3 text-mist">
          {album.category}
          {album.event_date && `, ${formatDate(album.event_date)}`}
        </p>
        {album.description && <p className="mt-3 max-w-2xl text-mist">{album.description}</p>}
      </div>
      <ul className="mx-auto grid max-w-7xl gap-3 px-4 pb-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
        {items.map((it) => {
          if (it.kind === "video") {
            const embed = it.video_url ? youtubeEmbed(it.video_url) : null;
            const file = publicStorageUrl(it.file_path);
            return (
              <li key={it.id} className="overflow-hidden rounded-xl border border-line bg-night">
                {embed ? (
                  <iframe src={embed} title={it.caption ?? "Video"} className="aspect-video w-full" allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
                ) : file ? (
                  <video src={file} controls className="aspect-video w-full" preload="metadata" />
                ) : it.video_url ? (
                  <a href={it.video_url} target="_blank" rel="noopener noreferrer" className="flex aspect-video items-center justify-center text-gold-light underline">
                    Watch video
                  </a>
                ) : null}
                {it.caption && <p className="p-3 text-sm text-mist">{it.caption}</p>}
              </li>
            );
          }
          const src = publicStorageUrl(it.file_path);
          return (
            <li key={it.id} className="overflow-hidden rounded-xl border border-line bg-night">
              <a href={src ?? "#"} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src ?? ""} alt={it.caption ?? album.title} className="aspect-[4/3] w-full object-cover" loading="lazy" />
              </a>
              {it.caption && <p className="p-3 text-sm text-mist">{it.caption}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
