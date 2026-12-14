"use client";

// Big-screen effects: the record bid, the KPL sting behind SOLD, confetti
// and purse counters. Every effect is skipped when the viewer asks for
// reduced motion.

import { useEffect, useMemo, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { Crown } from "lucide-react";
import { KplCrest } from "@/components/brand/logo";
import { getBrowserClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/format";
import { cn } from "@/components/ui/cn";

export interface AuctionRecord { price: number; player: string; lotId: string }

/**
 * The highest price paid so far in this auction. Read again whenever a
 * player is sold, so a reload of the projector page loses nothing.
 */
export function useAuctionRecord(auctionId: string, soldCount: number) {
  const [record, setRecord] = useState<AuctionRecord | null>(null);
  useEffect(() => {
    if (!soldCount) return;
    let cancelled = false;
    getBrowserClient()
      .from("auction_lots")
      .select("id, sold_price, player:players(full_name)")
      .eq("auction_id", auctionId)
      .eq("status", "sold")
      .not("sold_price", "is", null)
      .order("sold_price", { ascending: false })
      .order("closed_at", { ascending: true })
      .limit(1)
      .maybeSingle()
      .then(({ data }: { data: { id: string; sold_price: number; player: { full_name: string } | { full_name: string }[] | null } | null }) => {
        if (cancelled || !data) return;
        const p = Array.isArray(data.player) ? data.player[0] : data.player;
        setRecord({ price: Number(data.sold_price), player: p?.full_name ?? "", lotId: data.id });
      });
    return () => { cancelled = true; };
  }, [auctionId, soldCount]);
  return soldCount ? record : null;
}

export interface RecentSale { id: string; price: number; player: string; team: string; color: string; assigned: boolean }

/** The latest sales of this auction, newest first, read again after each sale. */
export function useRecentSales(auctionId: string, soldCount: number, limit = 5) {
  const [sales, setSales] = useState<RecentSale[]>([]);
  useEffect(() => {
    if (!soldCount) return;
    let cancelled = false;
    getBrowserClient()
      .from("auction_lots")
      .select("id, sold_price, assigned, player:players(full_name), team:teams!auction_lots_sold_team_id_fkey(name, primary_color)")
      .eq("auction_id", auctionId)
      .eq("status", "sold")
      .order("closed_at", { ascending: false })
      .limit(limit)
      .then(({ data }: { data: { id: string; sold_price: number; assigned: boolean | null; player: unknown; team: unknown }[] | null }) => {
        if (cancelled || !data) return;
        const one = <T,>(v: unknown) => (Array.isArray(v) ? v[0] : v) as T | null;
        setSales(data.map((d) => {
          const team = one<{ name: string; primary_color: string }>(d.team);
          return { id: d.id, price: Number(d.sold_price), assigned: Boolean(d.assigned), player: one<{ full_name: string }>(d.player)?.full_name ?? "", team: team?.name ?? "", color: team?.primary_color ?? "#d4a537" };
        }));
      });
    return () => { cancelled = true; };
  }, [auctionId, soldCount, limit]);
  return soldCount ? sales : [];
}

/** A money figure that counts to its new value instead of jumping. */
export function CountingMoney({ value, sym, className }: { value: number; sym: string; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduce) return;
    const controls = animate(mv, value, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [value, mv, reduce]);
  return <span className={className}>{formatMoney(reduce ? value : shown, sym)}</span>;
}

/** Repeatable random numbers, so a reload draws the same confetti. */
function seededRandom(seed: string) {
  const st = { h: 0 };
  for (const ch of seed) st.h = (st.h * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    st.h = (st.h * 1664525 + 1013904223) >>> 0;
    return st.h / 2 ** 32;
  };
}

/** Gold and team-coloured paper that bursts from the centre and falls. */
export function Confetti({ seed, colors, count = 70 }: { seed: string; colors: string[]; count?: number }) {
  const reduce = useReducedMotion();
  const pieces = useMemo(() => {
    const rnd = seededRandom(seed);
    return Array.from({ length: count }, (_, i) => ({
      i,
      x: (rnd() - 0.5) * 110,
      y: 40 + rnd() * 70,
      lift: 20 + rnd() * 35,
      rot: (rnd() - 0.5) * 900,
      w: 0.6 + rnd() * 0.9,
      delay: rnd() * 0.25,
      dur: 2.2 + rnd() * 1.6,
      color: colors[i % colors.length],
      round: rnd() > 0.7,
    }));
  }, [seed, colors, count]);
  if (reduce) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <motion.span key={p.i} className={cn("absolute left-1/2 top-[45%] block", p.round ? "rounded-full" : "rounded-[0.15vh]")}
          style={{ width: `${p.w}vw`, height: p.round ? `${p.w}vw` : `${p.w * 0.45}vw`, background: p.color }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.4 }}
          animate={{ x: [`0vw`, `${p.x * 0.6}vw`, `${p.x}vw`], y: [`0vh`, `-${p.lift}vh`, `${p.y}vh`], rotate: p.rot, opacity: [1, 1, 0], scale: 1 }}
          transition={{ duration: p.dur, delay: p.delay, ease: "easeOut", times: [0, 0.3, 1] }} />
      ))}
    </div>
  );
}

/** The KPL crest in a ring of turning gold light: the league's sting. */
export function KplSting({ logoUrl, className }: { logoUrl: string | null; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className={cn("relative flex items-center justify-center", className)}>
      <motion.div className="absolute inset-[-60%] rounded-full opacity-60"
        style={{ background: "repeating-conic-gradient(from 0deg, rgba(243,210,122,0.55) 0deg 6deg, transparent 6deg 22deg)", maskImage: "radial-gradient(circle, black 18%, transparent 62%)", WebkitMaskImage: "radial-gradient(circle, black 18%, transparent 62%)" }}
        initial={{ rotate: 0, scale: 0.6, opacity: 0 }} animate={{ rotate: reduce ? 0 : 120, scale: 1, opacity: 0.6 }} transition={{ duration: reduce ? 0 : 9, ease: "linear", opacity: { duration: 0.6 }, scale: { duration: 0.8 } }} />
      <motion.div className="relative" initial={reduce ? false : { scale: 0.2, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logoUrl ? <img src={logoUrl} alt="" className="h-full max-h-[22vh] w-auto drop-shadow-[0_0_4vh_rgba(243,210,122,0.55)]" />
          : <KplCrest className="h-[22vh] w-auto drop-shadow-[0_0_4vh_rgba(243,210,122,0.55)]" title="" />}
      </motion.div>
    </div>
  );
}

/** Shown on the spotlight while the live bid is the highest of the auction. */
export function RecordBadge() {
  const reduce = useReducedMotion();
  return (
    <motion.span initial={reduce ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 16 }}
      className="relative inline-flex items-center gap-[0.6vw] overflow-hidden rounded-full bg-metal px-[1.2vw] py-[0.6vh] font-display text-[2.3vh] font-black text-ink shadow-[0_0_4vh_rgba(243,210,122,0.5)]">
      <Crown className="size-[2.6vh]" aria-hidden />
      Highest bid of the auction
      {!reduce && <motion.span aria-hidden className="absolute inset-y-0 w-[30%] -skew-x-12 bg-white/60" initial={{ left: "-40%" }} animate={{ left: "140%" }} transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.2, ease: "easeInOut" }} />}
    </motion.span>
  );
}

/**
 * The moment a bid beats every price paid so far: a full-screen burst of
 * gold that names the new record and the one it broke, then gives the stage
 * back to the spotlight.
 */
export function RecordSting({ amount, team, teamColor, previous, sym, logoUrl, seed }: {
  amount: number; team: string; teamColor: string; previous: AuctionRecord; sym: string; logoUrl: string | null; seed: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div className="absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-ink/90 backdrop-blur-md"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
      <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(55% 60% at 50% 50%, ${teamColor}66, transparent 70%)` }} />
      {!reduce && (
        <>
          {/* Light beams sweeping across, like stadium floodlights. */}
          {[0, 1].map((i) => (
            <motion.div key={i} aria-hidden className="absolute top-[-20vh] h-[140vh] w-[18vw] bg-gradient-to-b from-gold-light/0 via-gold-light/35 to-gold-light/0 blur-[2vh]"
              style={{ rotate: i ? -18 : 18 }} initial={{ left: i ? "110%" : "-30%" }} animate={{ left: i ? "-30%" : "110%" }} transition={{ duration: 1.6, delay: 0.1 + i * 0.15, ease: "easeInOut" }} />
          ))}
          <Confetti seed={seed} colors={["#f3d27a", "#d4a537", "#fff3c9", teamColor, "#ff6a13"]} count={90} />
        </>
      )}
      <div className="relative flex flex-col items-center text-center">
        <KplSting logoUrl={logoUrl} className="h-[18vh]" />
        <motion.p initial={reduce ? false : { scale: 3, opacity: 0, letterSpacing: "0.4em" }} animate={{ scale: 1, opacity: 1, letterSpacing: "0.02em" }} transition={{ duration: 0.55, delay: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
          className="mt-[3vh] font-display text-[14vh] font-black leading-none text-metal">NEW RECORD</motion.p>
        <motion.p initial={reduce ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }}
          className="mt-[1.6vh] text-[3.2vh] text-mist">Highest bid of the auction so far</motion.p>
        <motion.p initial={reduce ? false : { opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.7, type: "spring", stiffness: 220, damping: 15 }}
          className="mt-[2.4vh] font-display text-[11vh] font-black leading-none tabular">
          {formatMoney(amount, sym)} <span className="text-[5vh] font-bold" style={{ color: teamColor }}>{team}</span>
        </motion.p>
        <motion.p initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="mt-[2.4vh] text-[2.6vh] text-steel">
          Beats {previous.player} at {formatMoney(previous.price, sym)}
        </motion.p>
      </div>
    </motion.div>
  );
}

/** A ring of gold light that spreads out from the price on every new bid. */
export function BidPulse({ id }: { id: string }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <motion.span key={id} aria-hidden className="pointer-events-none absolute left-[18%] top-1/2 size-[20vh] -translate-x-1/2 -translate-y-1/2 rounded-full border-[0.5vh] border-gold-light"
      initial={{ scale: 0.3, opacity: 0.9 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ duration: 0.9, ease: "easeOut" }} />
  );
}
