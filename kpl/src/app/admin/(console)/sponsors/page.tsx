import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { SponsorsManager } from "./client";

export const metadata: Metadata = { title: "Sponsors" };

export default async function SponsorsAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const { data } = await supabase.from("sponsors").select("*").order("sort_order").order("name");
  return (
    <>
      <PageHeader title="Sponsors" description="Partners shown on the home page and in the footer, grouped by tier." />
      <SponsorsManager sponsors={data ?? []} />
    </>
  );
}
