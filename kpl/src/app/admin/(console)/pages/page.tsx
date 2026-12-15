import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { PagesEditor } from "./client";

export const metadata: Metadata = { title: "Page text" };

// Public pages whose text is edited here. Important dates is built from the
// dates in Settings.
const PUBLIC_PATH: Record<string, string> = { rules: "/rules", auction_info: "/auction" };

export default async function PagesAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const { data: pages } = await supabase.from("site_pages").select("key, title, subtitle, body, updated_at").in("key", Object.keys(PUBLIC_PATH)).order("sort_order");
  return (
    <>
      <PageHeader title="Page text" description="Edit the text on the Rules and Auction pages. Start each group with ## and a heading, and each point with a dash. Important dates uses the dates in Settings, Website." />
      <PagesEditor pages={(pages ?? []).map((p) => ({ ...p, path: PUBLIC_PATH[p.key] }))} />
    </>
  );
}
