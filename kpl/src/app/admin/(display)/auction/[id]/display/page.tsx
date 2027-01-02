import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/env";
import { AuctionDisplay } from "./display";
import { SOUND_SLOTS, type DisplaySounds } from "@/lib/display-sounds";

export default async function DisplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: auction }, { data: site }, { data: settings }] = await Promise.all([
    supabase.from("auctions").select("id, name").eq("id", id).maybeSingle(),
    supabase.from("site_settings").select("short_name, season, logo_path, auction_venue").maybeSingle(),
    supabase.from("auction_settings").select("display_sounds").maybeSingle(),
  ]);
  if (!auction) notFound();
  // Addresses of the uploaded sound files, by slot.
  const stored = (settings?.display_sounds ?? {}) as DisplaySounds;
  const sounds: DisplaySounds = {};
  for (const { key } of SOUND_SLOTS) {
    const url = publicStorageUrl(stored[key]);
    if (url) sounds[key] = url;
  }
  return <AuctionDisplay auctionId={id} title={auction.name} brand={`${site?.short_name ?? "KPL"} ${site?.season ?? ""}`.trim()} logoUrl={publicStorageUrl(site?.logo_path)} venue={site?.auction_venue ?? null} sounds={sounds} />;
}
