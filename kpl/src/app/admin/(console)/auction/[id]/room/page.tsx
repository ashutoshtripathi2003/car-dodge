import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ControlRoom } from "./room";

export const metadata: Metadata = { title: "Auction control room" };

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin("run_auction");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: auction } = await supabase.from("auctions").select("id, name").eq("id", id).maybeSingle();
  if (!auction) notFound();
  // Categories with no "maximum per team" take one player per team in a draw.
  const { data: oneEach } = await supabase.from("player_categories").select("id").is("max_per_team", null);
  return <ControlRoom auctionId={id} name={auction.name} canManagePool={can(ctx, "manage_pool")} oneEachIds={(oneEach ?? []).map((c) => c.id)} />;
}
