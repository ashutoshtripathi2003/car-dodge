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
  return <ControlRoom auctionId={id} name={auction.name} canManagePool={can(ctx, "manage_pool")} />;
}
