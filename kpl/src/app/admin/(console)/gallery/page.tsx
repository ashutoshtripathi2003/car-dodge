import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { publicStorageUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { NewAlbumButton } from "./[id]/client";

export const metadata: Metadata = { title: "Gallery" };

export default async function GalleryAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const { data } = await supabase.from("gallery_albums").select("id, title, category, cover_path, event_date, is_published, gallery_items(count)").order("sort_order").order("event_date", { ascending: false });
  return (
    <>
      <PageHeader title="Gallery" description="Photo and video albums for matches, the auction and events." actions={<NewAlbumButton />} />
      {data?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.map((a) => {
            const n = (a.gallery_items as unknown as { count: number }[])?.[0]?.count ?? 0;
            const cover = publicStorageUrl(a.cover_path);
            return (
              <Link key={a.id} href={`/admin/gallery/${a.id}`} className="overflow-hidden rounded-xl border border-line bg-night/60 hover:border-gold/50">
                <div className="aspect-video bg-night-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {cover && <img src={cover} alt="" className="size-full object-cover" />}
                </div>
                <div className="p-4">
                  <p className="font-semibold">{a.title}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-steel">
                    {a.category}, {n} item{n === 1 ? "" : "s"}{a.event_date ? `, ${formatDate(a.event_date)}` : ""}
                    {!a.is_published && <Badge>Draft</Badge>}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      ) : <Panel><EmptyState title="No albums yet">Create an album, then add photos or video links to it.</EmptyState></Panel>}
    </>
  );
}
