"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { TeamCrest } from "@/components/public/team-crest";
import { usePlayerPhoto } from "@/components/admin/auction/live";
import { getBrowserClient } from "@/lib/supabase/client";
import { formatMoney, initials } from "@/lib/format";
import { label } from "@/lib/labels";

export type SquadPlayer = {
  id: string; full_name: string; photo_path: string | null; playing_role: string | null;
  price: number; acquisition: "auction" | "direct" | "retained"; category: string | null; category_color: string | null;
};
export type Squad = {
  id: string; name: string; short_name: string; logo_path: string | null; primary_color: string; secondary_color: string;
  purse_remaining: number; squad_limit: number; players: SquadPlayer[];
};

/**
 * Every team's squad, fetched while the squads are on screen and again
 * whenever the auction moves (`version` changes).
 */
export function useSquads(auctionId: string, enabled: boolean, version: string) {
  const [squads, setSquads] = useState<Squad[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getBrowserClient().rpc("get_auction_squads", { p_auction: auctionId }).then(({ data, error: e }: { data: unknown; error: { message: string } | null }) => {
      if (!live) return;
      if (e) setError("Could not load the squads.");
      else { setSquads(data as Squad[]); setError(null); }
    });
    return () => { live = false; };
  }, [auctionId, enabled, version]);
  return { squads, error };
}

export function SquadsView({ squads, error, sym }: { squads: Squad[] | null; error: string | null; sym: string }) {
  const reduce = useReducedMotion();
  if (!squads) return <p className="w-full text-center text-[3vh] text-steel">{error ?? "Loading the squads…"}</p>;
  if (!squads.length) return <p className="w-full text-center text-[3vh] text-steel">No teams yet.</p>;
  const most = Math.max(1, ...squads.map((s) => s.players.length));
  // Rows shrink a little when squads get long, so every player fits.
  const row = most > 10 ? "h-[5.2vh] text-[2.1vh]" : most > 7 ? "h-[6vh] text-[2.4vh]" : "h-[7vh] text-[2.7vh]";
  return (
    <section aria-label="Team squads" className="flex h-full w-full flex-col py-[2vh]">
      <h2 className="mb-[1.6vh] font-display text-[4.2vh] font-black leading-none">Squads so far</h2>
      <ul className="grid min-h-0 flex-1 gap-[1.2vw]" style={{ gridTemplateColumns: `repeat(${squads.length}, minmax(0, 1fr))` }}>
        {squads.map((t, i) => (
          <motion.li key={t.id} initial={reduce ? false : { opacity: 0, y: "3vh" }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.12, ease: [0.2, 0.8, 0.2, 1] }}
            className="flex min-h-0 flex-col overflow-hidden rounded-[1.6vh] border border-white/10 bg-ink/60">
            <div className="h-[0.6vh]" style={{ background: t.primary_color }} aria-hidden />
            <div className="flex items-center gap-[0.8vw] px-[1vw] py-[1.2vh]" style={{ background: `linear-gradient(180deg, ${t.primary_color}33, transparent)` }}>
              <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-[7.5vh] shrink-0 text-[2.2vh]" />
              <div className="min-w-0">
                <p className="truncate font-display text-[3vh] font-bold leading-tight">{t.name}</p>
                <p className="text-[1.8vh] tabular text-mist">
                  {t.players.length}/{t.squad_limit} players, <span className="text-gold-light">{formatMoney(t.purse_remaining, sym)}</span> left
                </p>
              </div>
            </div>
            {t.players.length ? (
              <ol className="min-h-0 flex-1 divide-y divide-white/[0.06] overflow-hidden px-[0.6vw]">
                {t.players.map((p) => <SquadRow key={p.id} p={p} sym={sym} row={row} />)}
              </ol>
            ) : (
              <p className="px-[1vw] py-[2vh] text-[2vh] text-steel">No players yet.</p>
            )}
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

function SquadRow({ p, sym, row }: { p: SquadPlayer; sym: string; row: string }) {
  const url = usePlayerPhoto(p.photo_path);
  const how = p.acquisition === "retained" ? "Retained" : p.acquisition === "direct" ? "Direct" : formatMoney(p.price, sym);
  return (
    <li className={`flex items-center gap-[0.7vw] ${row}`}>
      <span className="relative aspect-square h-[78%] shrink-0 overflow-hidden rounded-full bg-night-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="size-full object-cover" />
          : <span className="flex size-full items-center justify-center text-[0.7em] font-bold text-white/40" aria-hidden>{initials(p.full_name)}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-tight">{p.full_name}</span>
        <span className="block truncate text-[0.7em] leading-tight text-steel">
          {p.category && <span className="mr-[0.4vw] inline-block size-[1.1vh] rounded-full align-middle" style={{ background: p.category_color ?? "#d4a537" }} aria-hidden />}
          {[p.category, p.playing_role && label(p.playing_role)].filter(Boolean).join(", ")}
        </span>
      </span>
      <span className="shrink-0 pl-[0.4vw] font-display font-bold tabular text-gold-light">{how}</span>
    </li>
  );
}
