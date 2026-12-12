import type { Metadata } from "next";
import Link from "next/link";
import { Pin, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { label } from "@/lib/labels";

export const metadata: Metadata = { title: "News and updates" };

export default async function NewsAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const { data } = await supabase.from("announcements").select("id, title, slug, category, is_published, is_pinned, published_at, updated_at").order("is_pinned", { ascending: false }).order("updated_at", { ascending: false });
  return (
    <>
      <PageHeader title="News and updates" description="Announcements, notices and match-day news for the website." actions={<Link href="/admin/news/new" className={buttonClass("gold")}><Plus className="size-4" aria-hidden /> New update</Link>} />
      <Panel>
        {!data?.length ? (
          <EmptyState title="Nothing published yet" action={<Link href="/admin/news/new" className={buttonClass("gold")}>Write the first update</Link>}>Updates appear on the home page and the News page.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {data.map((a) => (
              <li key={a.id}>
                <Link href={`/admin/news/${a.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3.5 hover:bg-white/[0.02]">
                  {a.is_pinned && <Pin className="size-4 text-gold" aria-label="Pinned" />}
                  <span className="min-w-0 flex-1 font-medium">{a.title}</span>
                  <span className="text-xs text-steel">{label(a.category)}</span>
                  {a.is_published ? <Badge tone="success">Live</Badge> : <Badge>Draft</Badge>}
                  <span className="w-44 text-right text-xs text-steel">{a.is_published ? `Published ${formatDateTime(a.published_at)}` : `Edited ${formatDateTime(a.updated_at)}`}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
