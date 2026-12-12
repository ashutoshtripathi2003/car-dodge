import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { Stat } from "@/components/admin/stat";
import { formatMoney } from "@/lib/format";
import { TeamForm } from "../team-form";
import { SquadManager, DeleteTeam } from "./squad";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("manage_teams");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: t }, { data: c }, { data: members }, { data: s }] = await Promise.all([
    supabase.from("teams").select("*").eq("id", id).maybeSingle(),
    supabase.from("team_contacts").select("*").eq("team_id", id).maybeSingle(),
    supabase.from("team_members").select("id, acquisition, price, created_at, player:players(id, registration_id, full_name, playing_role)").eq("team_id", id).order("created_at"),
    supabase.from("auction_settings").select("currency_symbol, max_squad_size, min_squad_size").maybeSingle(),
  ]);
  if (!t) notFound();
  const sym = s?.currency_symbol ?? "₹";
  const limit = t.max_squad_size ?? s?.max_squad_size ?? 0;
  type M = { id: string; acquisition: string; price: number; player: { id: string; registration_id: string; full_name: string; playing_role: string } };
  return (
    <>
      <Link href="/admin/teams" className="mb-4 inline-flex items-center gap-1.5 text-sm text-steel hover:text-paper"><ArrowLeft className="size-4" aria-hidden /> Teams</Link>
      <PageHeader title={t.name} description={`${t.short_name}. Public page: /teams/${t.slug}`} actions={<DeleteTeam id={t.id} name={t.name} hasPlayers={(members?.length ?? 0) > 0} />} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Purse" value={formatMoney(t.initial_purse, sym)} />
        <Stat label="Spent" value={formatMoney(t.purse_spent, sym)} />
        <Stat label="Remaining" value={formatMoney(t.initial_purse - t.purse_spent, sym)} accent />
        <Stat label="Squad" value={`${t.players_bought} / ${limit}`} note={s?.min_squad_size ? `Minimum ${s.min_squad_size}` : undefined} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_420px]">
        <Panel>
          <PanelHeader title="Team details" />
          <div className="p-5">
            <TeamForm id={t.id} initial={{
              name: t.name, short_name: t.short_name, slug: t.slug, primary_color: t.primary_color, secondary_color: t.secondary_color,
              owner_name: t.owner_name ?? "", representative_name: t.representative_name ?? "", description: t.description ?? "",
              initial_purse: String(t.initial_purse), max_squad_size: t.max_squad_size?.toString() ?? "", sort_order: String(t.sort_order),
              is_active: t.is_active, logo_path: t.logo_path, owner_phone: c?.owner_phone ?? "", owner_email: c?.owner_email ?? "",
              representative_phone: c?.representative_phone ?? "", representative_email: c?.representative_email ?? "",
            }} />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Squad" description="Auction signings are added from the auction room. Add retained or direct signings here." />
          <SquadManager teamId={t.id} captainId={t.captain_player_id} currency={sym} members={(members ?? []) as unknown as M[]} />
        </Panel>
      </div>
    </>
  );
}
