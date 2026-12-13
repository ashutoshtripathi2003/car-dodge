import type { Metadata } from "next";
import Link from "next/link";
import { Gavel, MonitorPlay, ListOrdered } from "lucide-react";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { Badge, LiveDot, STATUS_TONE } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { formatDateTime, formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";
import { AuctionButton, CategoryManager } from "./client";

export const metadata: Metadata = { title: "Auctions" };

export default async function AuctionsPage() {
  const ctx = await requireAdmin(["manage_pool", "run_auction"]);
  const supabase = await createClient();
  const [{ data: auctions }, { data: lots }, { data: cats }, { data: settings }] = await Promise.all([
    supabase.from("auctions").select("id, name, status, scheduled_at, started_at, ended_at, format").order("created_at"),
    supabase.from("auction_lots").select("auction_id, category_id, status, sold_price"),
    supabase.from("player_categories").select("*").order("sort_order").order("name"),
    supabase.from("auction_settings").select("currency_symbol, default_base_price").maybeSingle(),
  ]);
  const sym = settings?.currency_symbol ?? "₹";
  const manage = can(ctx, "manage_pool");
  const run = can(ctx, "run_auction");
  const stats = (aid: string) => {
    const l = (lots ?? []).filter((x) => x.auction_id === aid);
    return { total: l.length, sold: l.filter((x) => x.status === "sold").length, unsold: l.filter((x) => x.status === "unsold").length, spent: l.reduce((s, x) => s + (x.sold_price ?? 0), 0) };
  };

  return (
    <>
      <PageHeader title="Auctions" description="Build the player pool, then run the auction from the control room." actions={manage && <AuctionButton />} />
      <div className="space-y-6">
        {!auctions?.length ? (
          <Panel><EmptyState icon={<Gavel className="size-6" />} title="No auctions yet" action={manage && <AuctionButton />}>Create the auction, add categories, then fill the pool with approved, auction-eligible players.</EmptyState></Panel>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {auctions.map((a) => {
              const s = stats(a.id);
              return (
                <Panel key={a.id} as="article" className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl">{a.name}</h2>
                      <p className="mt-1 text-sm text-steel">
                        {a.status === "completed" ? `Finished ${formatDateTime(a.ended_at)}` : a.started_at ? `Started ${formatDateTime(a.started_at)}` : a.scheduled_at ? `Scheduled for ${formatDateTime(a.scheduled_at)}` : "Not scheduled"}
                      </p>
                      <p className="mt-0.5 text-sm text-mist">{a.format === "category_draw" ? "Category draw: chits, garage, average last player" : "Queue: players in pool order"}</p>
                    </div>
                    <Badge tone={STATUS_TONE[a.status] ?? "neutral"}>{a.status === "live" && <LiveDot />}{label(a.status)}</Badge>
                  </div>
                  <dl className="mt-5 grid grid-cols-4 gap-3 text-center">
                    {[["In pool", s.total], ["Sold", s.sold], ["Unsold", s.unsold], ["Spent", formatMoney(s.spent, sym)]].map(([k, v]) => (
                      <div key={k as string} className="rounded-lg bg-ink/40 px-2 py-3"><dt className="text-xs text-steel">{k}</dt><dd className="mt-1 font-display text-xl tabular">{v}</dd></div>
                    ))}
                  </dl>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {run && a.status !== "completed" && <Link className={buttonClass("gold", "sm")} href={`/admin/auction/${a.id}/room`}><Gavel className="size-4" aria-hidden /> Control room</Link>}
                    <Link className={buttonClass(run && a.status !== "completed" ? "subtle" : "gold", "sm")} href={`/admin/auction/${a.id}`}><ListOrdered className="size-4" aria-hidden /> {manage ? "Manage pool" : "View pool"}</Link>
                    <Link className={buttonClass("ghost", "sm")} href={`/admin/auction/${a.id}/display`} target="_blank"><MonitorPlay className="size-4" aria-hidden /> Big-screen display</Link>
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
        <Panel>
          <PanelHeader title="Player categories" description="Group players into sets such as Marquee or Uncapped, each with its own base price and an optional per-team limit." />
          <CategoryManager categories={cats ?? []} counts={Object.fromEntries((cats ?? []).map((c) => [c.id, (lots ?? []).filter((l) => l.category_id === c.id).length]))} symbol={sym} defaultPrice={settings?.default_base_price ?? 0} canEdit={manage} />
        </Panel>
      </div>
    </>
  );
}
