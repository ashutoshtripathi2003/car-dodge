import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel } from "@/components/ui/misc";
import { NewsEditor } from "./editor";

export const metadata: Metadata = { title: "Edit update" };

export default async function NewsEdit({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("manage_content");
  const { id } = await params;
  let initial = { title: "", slug: "", category: "general", excerpt: "", body: "", cover_path: null as string | null, is_pinned: false, is_published: false };
  if (id !== "new") {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const supabase = await createClient();
    const { data } = await supabase.from("announcements").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    initial = { title: data.title, slug: data.slug, category: data.category, excerpt: data.excerpt ?? "", body: data.body, cover_path: data.cover_path, is_pinned: data.is_pinned, is_published: data.is_published };
  }
  return (
    <>
      <Link href="/admin/news" className="mb-4 inline-flex items-center gap-1.5 text-sm text-steel hover:text-paper"><ArrowLeft className="size-4" aria-hidden /> News and updates</Link>
      <PageHeader title={id === "new" ? "New update" : "Edit update"} />
      <Panel className="p-6"><NewsEditor id={id === "new" ? null : id} initial={initial} /></Panel>
    </>
  );
}
