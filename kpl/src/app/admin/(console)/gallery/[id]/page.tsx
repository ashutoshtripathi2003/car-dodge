import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { AlbumForm, AlbumItems } from "./client";

export const metadata: Metadata = { title: "Album" };

export default async function AlbumAdmin({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("manage_content");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: a }, { data: items }] = await Promise.all([
    supabase.from("gallery_albums").select("*").eq("id", id).maybeSingle(),
    supabase.from("gallery_items").select("*").eq("album_id", id).order("sort_order"),
  ]);
  if (!a) notFound();
  return (
    <>
      <Link href="/admin/gallery" className="mb-4 inline-flex items-center gap-1.5 text-sm text-steel hover:text-paper"><ArrowLeft className="size-4" aria-hidden /> Gallery</Link>
      <PageHeader title={a.title} description={a.is_published ? `Live at /gallery/${a.slug}` : "Draft, not visible on the website"} />
      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <Panel><PanelHeader title="Album details" /><div className="p-5"><AlbumForm album={a} /></div></Panel>
        <Panel><PanelHeader title="Photos and videos" /><AlbumItems albumId={a.id} items={items ?? []} /></Panel>
      </div>
    </>
  );
}
