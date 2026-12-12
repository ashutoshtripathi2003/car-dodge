import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, EmptyState } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { TeamCrest } from "@/components/public/team-crest";
import { formatMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  await requireAdmin("manage_teams");
  const supabase = await createClient();
  const [{ data: teams }, { data: s }] = await Promise.all([
    supabase.from("teams").select("*").order("sort_order").order("name"),
    supabase.from("auction_settings").select("currency_symbol, max_squad_size").maybeSingle(),
  ]);
  const sym = s?.currency_symbol ?? "₹";
  return (
    <>
      <PageHeader
        title="Teams"
        description="Franchises, their purses and squads. Purse and squad counts update automatically from the auction and direct signings."
        actions={<Link href="/admin/teams/new" className={buttonClass("gold")}><Plus className="size-4" aria-hidden /> New team</Link>}
      />
      {!teams?.length ? (
        <Panel><EmptyState title="No teams yet" action={<Link href="/admin/teams/new" className={buttonClass("gold")}>Create the first team</Link>}>Add each franchise with its purse before preparing the auction.</EmptyState></Panel>
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-xs text-steel">
              <tr><th className="px-5 py-3 font-medium">Team</th><th className="px-3 py-3 font-medium">Owner</th><th className="px-3 py-3 text-right font-medium">Purse</th><th className="px-3 py-3 text-right font-medium">Spent</th><th className="px-3 py-3 text-right font-medium">Remaining</th><th className="px-5 py-3 text-right font-medium">Squad</th></tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {teams.map((t) => (
                <tr key={t.id} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-3">
                    <Link href={`/admin/teams/${t.id}`} className="flex items-center gap-3 font-medium hover:text-gold-light">
                      <TeamCrest name={t.name} shortName={t.short_name} primary={t.primary_color} secondary={t.secondary_color} logoPath={t.logo_path} className="size-9 text-xs" />
                      <span>{t.name}<span className="block text-xs font-normal text-steel">{t.short_name}{!t.is_active && ", hidden"}</span></span>
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-mist">{t.owner_name ?? "Not set"}</td>
                  <td className="px-3 py-3 text-right tabular">{formatMoney(t.initial_purse, sym)}</td>
                  <td className="px-3 py-3 text-right tabular">{formatMoney(t.purse_spent, sym)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-gold-light tabular">{formatMoney(t.initial_purse - t.purse_spent, sym)}</td>
                  <td className="px-5 py-3 text-right tabular">{t.players_bought} / {t.max_squad_size ?? s?.max_squad_size ?? "?"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  );
}
