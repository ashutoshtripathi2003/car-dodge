import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { FixturesManager } from "./client";

export const metadata: Metadata = { title: "Fixtures and results" };

export default async function FixturesAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const [{ data: fixtures }, { data: teams }, { data: settings }] = await Promise.all([
    supabase.from("fixtures").select("*, result:match_results(*)").order("starts_at").order("match_number"),
    supabase.from("teams").select("id, name, short_name").eq("is_active", true).order("sort_order"),
    supabase.from("site_settings").select("venue, overs_per_innings").maybeSingle(),
  ]);
  return (
    <>
      <PageHeader title="Fixtures and results" description="Schedule matches and record scores. The points table and net run rate update from these results." />
      <FixturesManager fixtures={(fixtures ?? []) as never} teams={teams ?? []} defaultVenue={settings?.venue ?? ""} overs={settings?.overs_per_innings ?? 10} />
    </>
  );
}
