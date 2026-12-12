import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/env";
import { AuctionDisplay } from "./display";

export default async function DisplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: auction }, { data: site }] = await Promise.all([
    supabase.from("auctions").select("id, name").eq("id", id).maybeSingle(),
    supabase.from("site_settings").select("short_name, season, logo_path, auction_venue").maybeSingle(),
  ]);
  if (!auction) notFound();
  return <AuctionDisplay auctionId={id} title={auction.name} brand={`${site?.short_name ?? "KPL"} ${site?.season ?? ""}`.trim()} logoUrl={publicStorageUrl(site?.logo_path)} venue={site?.auction_venue ?? null} />;
}
