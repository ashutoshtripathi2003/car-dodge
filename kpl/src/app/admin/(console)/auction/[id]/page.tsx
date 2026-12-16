import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Gavel, MonitorPlay, Upload } from "lucide-react";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { Badge, LiveDot, STATUS_TONE } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { label } from "@/lib/labels";
import { AuctionButton, DeleteAuctionButton } from "../client";
import { PoolManager, type PoolLot } from "./pool";

export const metadata: Metadata = { title: "Auction pool" };

export default async function PoolPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin(["manage_pool", "run_auction"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: auction } = await supabase.from("auctions").select("id, name, status, scheduled_at, format").eq("id", id).maybeSingle();
  if (!auction) notFound();
  const [{ data: lots }, { data: cats }, { data: teams }, { data: settings }] = await Promise.all([
    supabase.from("auction_lots").select("id, sequence, status, base_price, category_id, round, sold_price, sold_team_id, bid_count, notes, players(id, registration_id, full_name, playing_role, city)")
      .eq("auction_id", id).order("sequence"),
    supabase.from("player_categories").select("id, name, color, base_price, sort_order").order("sort_order").order("name"),
    supabase.from("teams").select("id, short_name, name"),
    supabase.from("auction_settings").select("currency_symbol, default_base_price").maybeSingle(),
  ]);
  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const rows: PoolLot[] = (lots ?? []).map((l) => {
    const p = l.players as unknown as { id: string; registration_id: string; full_name: string; playing_role: string; city: string | null };
    return { id: l.id, sequence: l.sequence, status: l.status, base_price: l.base_price, category_id: l.category_id, round: l.round, sold_price: l.sold_price,
      sold_team: l.sold_team_id ? teamName.get(l.sold_team_id) ?? null : null, bid_count: l.bid_count, player_id: p.id, registration_id: p.registration_id,
      full_name: p.full_name, playing_role: p.playing_role, city: p.city };
  });
  const manage = can(ctx, "manage_pool") && auction.status !== "completed";
  const owner = can(ctx, "manage_settings");
  return (
    <>
      <PageHeader
        title={auction.name}
        description={<span className="inline-flex items-center gap-2"><Badge tone={STATUS_TONE[auction.status] ?? "neutral"}>{auction.status === "live" && <LiveDot />}{label(auction.status)}</Badge> {rows.length} players in the pool</span>}
        actions={<>
          {can(ctx, "manage_pool") && <AuctionButton auction={auction} hideDelete={owner} />}
          {owner && <DeleteAuctionButton auction={auction} poolCount={rows.length} soldCount={rows.filter((r) => r.status === "sold").length} />}
          {manage && <Link className={buttonClass("ghost", "sm")} href={`/admin/auction/${id}/import`}><Upload className="size-4" aria-hidden /> Import pool</Link>}
          <Link className={buttonClass("ghost", "sm")} href={`/admin/auction/${id}/display`} target="_blank"><MonitorPlay className="size-4" aria-hidden /> Big-screen display</Link>
          {can(ctx, "run_auction") && auction.status !== "completed" && <Link className={buttonClass("gold", "sm")} href={`/admin/auction/${id}/room`}><Gavel className="size-4" aria-hidden /> Control room</Link>}
        </>}
      />
      <PoolManager auctionId={id} lots={rows} categories={cats ?? []} symbol={settings?.currency_symbol ?? "₹"} defaultPrice={settings?.default_base_price ?? 0} canEdit={manage} />
    </>
  );
}
