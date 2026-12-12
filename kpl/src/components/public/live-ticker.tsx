"use client";
import { useEffect, useState } from "react";
import { Gavel } from "lucide-react";
import { LiveDot } from "@/components/ui/badge";
import { PlayerAvatar } from "@/components/public/player-avatar";
import { formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";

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

export function LiveTicker({ currency }: { currency: string }) {
  const [live, setLive] = useState<Live | null | undefined>(undefined);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch("/api/public/live-auction", { cache: "no-store" });
        const j = await r.json();
        if (!stop) setLive(j.live);
      } catch {
        /* keep last state */
      }
    };
    load();
    const id = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(id);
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
    </section>
  );
}
