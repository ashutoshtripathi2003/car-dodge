"use client";
import { useEffect, useState } from "react";
import { Gavel } from "lucide-react";
import { LiveDot } from "@/components/ui/badge";
import { PlayerAvatar } from "@/components/public/player-avatar";
import { formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";
import { getBrowserClient } from "@/lib/supabase/client";

interface Live {
  auction_name: string;
  status: "live" | "paused";
  full_name: string | null;
  playing_role: string | null;
  category: string | null;
  base_price: number | null;
  current_bid: number | null;
  leading_team: string | null;
  leading_color: string | null;
  photo: string | null;
}

/** How often open pages ask Supabase for the current player and bid. */
const POLL_MS = 3000;

/**
 * Live auction ticker. Each open page reads the public auction view straight
 * from Supabase every few seconds (no page reload, and no request to the
 * website host), so a crowd watching on auction day costs no Netlify
 * credits. When a new player comes up it reads the last sale from Supabase
 * and asks the website once for the new player's photo link (photos are
 * private). The results list further down updates when the page is reloaded.
 */
interface LastSold {
  full_name: string;
  team_name: string | null;
  sold_price: number | null;
}

export function LiveTicker({ currency }: { currency: string }) {
  const [live, setLive] = useState<Live | null | undefined>(undefined);
  const [lastSold, setLastSold] = useState<LastSold | null>(null);
  useEffect(() => {
    let stop = false;
    let current = "";
    let photo: string | null = null;
    const supabase = getBrowserClient();
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await supabase
        .from("public_live_auction")
        .select("auction_id, auction_name, status, full_name, playing_role, category, base_price, current_bid, leading_team, leading_color")
        .maybeSingle();
      if (stop || error) return; // keep the last state on a network blip
      const key = data ? `${data.auction_id}:${data.full_name ?? ""}` : "";
      if (key !== current) {
        current = key;
        photo = null;
        if (data) supabase
          .from("public_auction_results")
          .select("full_name, team_name, sold_price")
          .eq("auction_id", data.auction_id)
          .eq("status", "sold")
          .order("sold_at", { ascending: false })
          .limit(1)
          .maybeSingle()
          .then(({ data: sold }: { data: unknown }) => { if (!stop) setLastSold((sold as LastSold | null) ?? null); });
        if (data?.full_name) {
          fetch("/api/public/live-auction", { cache: "no-store" })
            .then((r) => r.json())
            .then((j) => {
              if (stop || current !== key || j.live?.full_name !== data.full_name) return;
              photo = j.live.photo ?? null;
              setLive((l) => (l ? { ...l, photo } : l));
            })
            .catch(() => {});
        }
      }
      setLive(data ? { ...(data as Omit<Live, "photo">), photo } : null);
    };
    load();
    const id = setInterval(load, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!live) return null;
  return (
    <section aria-live="polite" className="relative overflow-hidden rounded-2xl border border-ember/40 bg-[linear-gradient(120deg,rgba(255,106,19,0.12),rgba(10,19,48,0.9))] p-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-ember">
        <LiveDot /> {live.status === "paused" ? "Auction paused" : "Live from the auction room"}
      </p>
      {live.full_name ? (
        <div className="mt-4 flex flex-wrap items-center gap-5">
          <PlayerAvatar name={live.full_name} url={live.photo} className="size-20" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-4xl font-black leading-none">{live.full_name}</p>
            <p className="mt-1 text-mist">
              {[live.playing_role && label(live.playing_role), live.category].filter(Boolean).join(", ")}
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm text-steel">{live.current_bid ? `Highest bid: ${live.leading_team}` : "Base price"}</p>
            <p className="font-display text-5xl font-black text-metal tabular">{formatMoney(live.current_bid ?? live.base_price, currency)}</p>
          </div>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-mist">
          <Gavel className="size-5 text-gold" aria-hidden /> The next player will be on the block shortly.
        </p>
      )}
      {lastSold && (
        <p className="mt-4 border-t border-white/10 pt-3 text-sm text-mist">
          Last sold: <span className="font-semibold text-paper">{lastSold.full_name}</span>
          {lastSold.team_name && <> to {lastSold.team_name}</>}
          {lastSold.sold_price !== null && <> for {formatMoney(lastSold.sold_price, currency)}</>}
        </p>
      )}
    </section>
  );
}
