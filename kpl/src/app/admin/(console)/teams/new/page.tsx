import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel } from "@/components/ui/misc";
import { TeamForm } from "../team-form";

export const metadata: Metadata = { title: "New team" };

export default async function NewTeamPage() {
  await requireAdmin("manage_teams");
  const supabase = await createClient();
  const { data: s } = await supabase.from("auction_settings").select("default_purse").maybeSingle();
  return (
    <>
      <PageHeader title="New team" />
      <Panel className="p-6">
        <TeamForm initial={{
          name: "", short_name: "", slug: "", primary_color: "#d4a537", secondary_color: "#0a1330", owner_name: "", representative_name: "",
          description: "", initial_purse: String(s?.default_purse ?? ""), max_squad_size: "", sort_order: "0", is_active: true, logo_path: null,
          owner_phone: "", owner_email: "", representative_phone: "", representative_email: "",
        }} />
      </Panel>
    </>
  );
}
