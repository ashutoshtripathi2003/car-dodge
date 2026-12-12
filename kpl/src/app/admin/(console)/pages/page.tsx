import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { PagesEditor, FaqEditor } from "./client";

export const metadata: Metadata = { title: "Website pages" };

const PUBLIC_PATH: Record<string, string> = {
  about: "/about", format: "/about/format", rules: "/about/rules", eligibility: "/about/eligibility",
  important_dates: "/about/important-dates", team_info: "/teams", auction_info: "/auction", contact: "/contact",
};

export default async function PagesAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const [{ data: pages }, { data: faqs }] = await Promise.all([
    supabase.from("site_pages").select("key, title, subtitle, body, updated_at").order("sort_order"),
    supabase.from("faqs").select("*").order("sort_order").order("created_at"),
  ]);
  return (
    <>
      <PageHeader title="Website pages" description="Edit the About, format, rules, eligibility, dates, team, auction and contact pages, plus the FAQ." />
      <PagesEditor pages={(pages ?? []).map((p) => ({ ...p, path: PUBLIC_PATH[p.key] ?? "/" }))} />
      <FaqEditor faqs={faqs ?? []} />
    </>
  );
}
