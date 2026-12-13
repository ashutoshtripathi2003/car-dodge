import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { PoolImport } from "./wizard";

export const metadata: Metadata = { title: "Import auction pool" };

export default async function PoolImportPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin("manage_pool");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: auction }, { data: cats }] = await Promise.all([
    supabase.from("auctions").select("id, name, status").eq("id", id).maybeSingle(),
    supabase.from("player_categories").select("name").order("sort_order"),
  ]);
  if (!auction || auction.status === "completed") notFound();
  return (
    <>
      <PageHeader title="Import auction pool" description={`Add players to ${auction.name} from a spreadsheet. Each row needs a registration ID or a player name; role, category and base price are optional.`} />
      <PoolImport auctionId={id} categories={(cats ?? []).map((c) => c.name)} canRegister={can(ctx, "review_players")} />
    </>
  );
}
