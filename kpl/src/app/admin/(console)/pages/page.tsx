import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { PagesEditor } from "./client";

export const metadata: Metadata = { title: "Rules and dates" };

// The public site has two editable text pages.
const PUBLIC_PATH: Record<string, string> = { rules: "/rules", important_dates: "/important-dates" };

export default async function PagesAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const { data: pages } = await supabase.from("site_pages").select("key, title, subtitle, body, updated_at").in("key", Object.keys(PUBLIC_PATH)).order("sort_order");
  return (
    <>
      <PageHeader title="Rules and dates" description="Edit the Rules and Important dates pages." />
      <PagesEditor pages={(pages ?? []).map((p) => ({ ...p, path: PUBLIC_PATH[p.key] }))} />
    </>
  );
}
