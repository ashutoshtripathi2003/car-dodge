"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Crown, Maximize } from "lucide-react";
import { KplCrest } from "@/components/brand/logo";
import { TeamCrest } from "@/components/public/team-crest";
import { cn } from "@/components/ui/cn";
import { useAuctionRoom, useCountdown, usePlayerPhoto, useTicker } from "@/components/admin/auction/live";
import { formatMoney, initials } from "@/lib/format";
import { label } from "@/lib/labels";
import type { BoardLot, RoomBoard, RoomState } from "@/app/admin/(console)/auction/actions";
import { GarageRun } from "./garage-run";
import { SoundButton, useDisplaySound, type SceneSound } from "./display-sound";
import { scheduleSoldSound } from "./garage-sound";
import type { DisplaySounds } from "@/lib/display-sounds";
import { BidPulse, Confetti, CountingMoney, KplSting, RecordBadge, RecordSting, useAuctionRecord, useRecentSales, type AuctionRecord, type RecentSale } from "./display-fx";

const SPLASH_MS = 9000;
/** A garage scene can still start this long after the decision (a slow connection), and then plays in full. */
const GARAGE_WINDOW_MS = 20000;
/** How long the chit-draw reveal plays before the player spotlight. */
const DRAW_MS = 4200;
/** How long the new-record burst holds the stage. */
const RECORD_MS = 3600;

export function AuctionDisplay({ auctionId, title, brand, logoUrl, venue, sounds }: { auctionId: string; title: string; brand: string; logoUrl: string | null; venue: string | null; sounds: DisplaySounds }) {
  const { state, error, serverNow, stale } = useAuctionRoom(auctionId);
  const seconds = useCountdown(state, serverNow);
  const now = useTicker();
  const sym = state?.settings.currency_symbol ?? "₹";
  const cur = state?.current ?? null;
  const last = state?.last_closed ?? null;
  // Show the SOLD / UNSOLD moment for a few seconds after a lot closes,
  // unless the next player is already on the block.
  const draw = state?.auction.format === "category_draw";
  // With reduced motion, a garage player gets the still GARAGE card instead of the truck.
  const reduceMotion = useReducedMotion();
  // The garage truck scene always plays to its end, however late the screen
  // heard about the decision: it closes itself when it is done.
  const garage = Boolean(last && draw && last.status === "unsold" && !reduceMotion);
  const [garageDone, setGarageDone] = useState<string | null>(null);
  const lastKey = last ? `${last.lot_id}:${last.closed_at}` : null;
  const splashMs = garage ? GARAGE_WINDOW_MS : SPLASH_MS;
  const splash = last && !cur && now > 0 && !(garage && garageDone === lastKey) && serverNow() - new Date(last.closed_at).getTime() < splashMs ? last : null;
  const sound = useDisplaySound(sounds);
  const board = state?.board ?? null;
  // Play the chit draw when the player on the block was just drawn.
  const chit = state?.events.find((e) => e.event_type === "chit_drawn");
  const drawing = draw && cur && chit && chit.data.lot_id === cur.lot.id && now > 0 && serverNow() - new Date(chit.created_at).getTime() < DRAW_MS ? chit : null;

  // The highest price paid so far, and whether the live bid has beaten it.
  const record = useAuctionRecord(auctionId, state?.counts.sold ?? 0);
  const sales = useRecentSales(auctionId, state?.counts.sold ?? 0);
  const lot = cur?.lot ?? null;
  const isRecord = Boolean(lot && lot.current_bid !== null && record && lot.current_bid > record.price);
  const leader = lot?.current_team_id ? state?.teams.find((t) => t.id === lot.current_team_id) ?? null : null;
  // Play the record burst once per player, the first time a bid breaks the record.
  const [sting, setSting] = useState<{ key: string; at: number; amount: number; team: string; color: string; previous: AuctionRecord } | null>(null);
  const lotKey = lot ? `${lot.id}:${lot.round}` : "";
  if (isRecord && record && leader && sting?.key !== lotKey && now > 0) {
    setSting({ key: lotKey, at: now, amount: lot!.current_bid!, team: leader.name, color: lighten(leader.primary_color), previous: record });
  }
  const showSting = sting && sting.key === lotKey && now - sting.at < RECORD_MS ? sting : null;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      <Backdrop color={cur?.category?.color ?? board?.category.color} />
      <header className="relative z-10 flex items-center gap-5 px-[3vw] pt-[2.2vh]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logoUrl ? <img src={logoUrl} alt="" className="h-[7vh] w-auto" /> : <KplCrest className="h-[7vh] w-auto" />}
        <div className="min-w-0">
          <p className="font-display text-[3.2vh] font-bold leading-none">{title}</p>
          <p className="mt-1 text-[1.8vh] text-steel">{[brand, venue].filter(Boolean).join(", ")}</p>
        </div>
        <div className="ml-auto flex items-center gap-6 text-[1.9vh]">
          {state && (
            <>
              <span className="text-steel"><b className="font-display text-[2.6vh] text-paper tabular">{state.counts.sold}</b> sold</span>
              <span className="text-steel"><b className="font-display text-[2.6vh] text-paper tabular">{draw ? state.counts.queued + state.counts.unsold + state.counts.live : state.counts.queued}</b> to go</span>
              <StatusPill status={state.auction.status} />
            </>
          )}
          {<SoundButton on={sound.on} onToggle={sound.toggle} />}
          <FullscreenButton />
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 items-center px-[3vw]">
        {!state ? (
          <p className="w-full text-center text-[3vh] text-steel">{error ?? "Connecting…"}</p>
        ) : cur ? (
          <Spotlight state={state} seconds={seconds} sym={sym} isRecord={isRecord} />
        ) : draw && board && (state.auction.status === "live" || state.auction.status === "paused") ? (
          <CategoryBoard board={board} sym={sym} />
        ) : (
          <Interval state={state} sym={sym} record={record} sales={sales} />
        )}
      </main>

      {state && <PurseStrip state={state} sym={sym} />}
      {stale && <p className="absolute bottom-[14vh] left-1/2 z-20 -translate-x-1/2 rounded-full bg-danger/90 px-4 py-1 text-[1.6vh]">Reconnecting…</p>}
      <AnimatePresence>{splash && garage ? (
        <GarageRun key={`garage:${splash.lot_id}:${splash.closed_at}`} onDone={() => setGarageDone(`${splash.lot_id}:${splash.closed_at}`)} name={splash.player.full_name} photoPath={splash.player.photo_path}
          category={board?.category.id === splash.category_id ? board?.category.name : undefined} sound={sound.scene} />
      ) : splash && <Splash key={splash.lot_id} last={splash} sym={sym} draw={draw} logoUrl={logoUrl} topSale={record?.lotId === splash.lot_id && state!.counts.sold > 1} sound={sound.scene}
        category={board?.category.id === splash.category_id ? board?.category.name : undefined} />}</AnimatePresence>
      <AnimatePresence>{showSting && !drawing && <RecordSting key={showSting.key} amount={showSting.amount} team={showSting.team} teamColor={showSting.color} previous={showSting.previous} sym={sym} logoUrl={logoUrl} seed={showSting.key} />}</AnimatePresence>
      <AnimatePresence>{drawing && board && cur && <ChitDraw key={drawing.id} board={board} pickedLot={cur.lot.id} pickedName={cur.player.full_name} garage={drawing.data.garage === true} />}</AnimatePresence>
    </div>
  );
}

function Backdrop({ color }: { color?: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_-10%,#16255a_0%,#0a1330_38%,#04060c_75%)]" />
      <div className="absolute -top-[30vh] left-1/2 h-[70vh] w-[90vw] -translate-x-1/2 rounded-full opacity-25 blur-[120px] transition-colors duration-700" style={{ background: color ?? "#d4a537" }} />
      {/* Pitch lines */}
      <svg className="absolute inset-x-0 bottom-0 h-[40vh] w-full opacity-[0.07]" viewBox="0 0 100 40" preserveAspectRatio="none">
        <path d="M0 40 L35 0 M100 40 L65 0 M20 40 L42 0 M80 40 L58 0" stroke="white" strokeWidth="0.15" fill="none" />
      </svg>
    </div>
  );
}

function StatusPill({ status }: { status: RoomState["auction"]["status"] }) {
  const map = { live: ["Live", "bg-ember text-ink"], paused: ["Paused", "bg-gold text-ink"], scheduled: ["Starting soon", "bg-white/10 text-paper"], completed: ["Concluded", "bg-white/10 text-paper"] } as const;
  const [text, cls] = map[status];
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[1.8vh] font-bold", cls)}>
      {status === "live" && <span className="size-[1.1vh] animate-pulse rounded-full bg-ink" aria-hidden />}{text}
    </span>
  );
}

function Spotlight({ state, seconds, sym, isRecord }: { state: RoomState; seconds: number | null; sym: string; isRecord: boolean }) {
  const cur = state.current!;
  const { lot, player } = cur;
  const leader = lot.current_team_id ? state.teams.find((t) => t.id === lot.current_team_id) : null;
  const facts = [
    player.age && [`${player.age}`, "Age"],
    player.city && [player.city, "From"],
    player.batting_style && [label(player.batting_style).replace(/ batting$/i, ""), "Bats"],
    player.bowling_style && [label(player.bowling_style), "Bowls"],
    player.experience_years !== null && [`${player.experience_years} yrs`, "Experience"],
  ].filter(Boolean) as [string, string][];
  const reduce = useReducedMotion();
  return (
    <div className="grid w-full grid-cols-[30vw_1fr] items-center gap-[3vw]">
      <motion.div key={lot.id + lot.round} initial={reduce ? false : { opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
        <PhotoFrame path={player.photo_path} name={player.full_name} color={cur.category?.color} />
      </motion.div>
      <div className="min-w-0">
        <div className="flex items-center gap-4 text-[2.1vh] text-mist">
          {cur.category && <span className="rounded-md px-3 py-1 font-display text-[2.3vh] font-bold text-ink" style={{ background: cur.category.color }}>{cur.category.name}</span>}
          <span>Lot {lot.sequence}</span>
          {lot.round > 1 && <span className="text-ember">Round {lot.round}</span>}
        </div>
        <motion.h1 key={lot.id} initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.1 }}
          className="mt-[1.2vh] font-display text-[10vh] font-black leading-[0.92] tracking-tight [text-wrap:balance]">{player.full_name}</motion.h1>
        {player.playing_role && <p className="mt-[1.4vh] font-display text-[3.6vh] font-semibold text-gold-light">{label(player.playing_role)}</p>}
        <dl className="mt-[2.4vh] flex flex-wrap gap-x-[2.6vw] gap-y-[1.4vh]">
          {facts.map(([v, k]) => (
            <div key={k}><dt className="text-[1.7vh] text-steel">{k}</dt><dd className="font-display text-[3vh] font-semibold">{v}</dd></div>
          ))}
        </dl>

        <div className="mt-[4vh] flex items-end gap-[3vw]">
          <div className="relative min-w-0 flex-1">
            {lot.current_bid !== null && <BidPulse id={`${lot.id}:${lot.current_bid}`} />}
            <div className="flex h-[4.4vh] items-center gap-[1vw]">
              <p className="text-[2.1vh] text-steel">{lot.current_bid === null ? "Base price" : "Current bid"}</p>
              {isRecord && <RecordBadge />}
            </div>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p key={lot.current_bid ?? "base"} initial={reduce ? false : { opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -30 }} transition={{ duration: 0.35 }}
                className={cn("font-display text-[13vh] font-black leading-none tabular", lot.current_bid === null ? "text-paper/80" : "text-metal", isRecord && "drop-shadow-[0_0_3vh_rgba(243,210,122,0.55)]")}>
                {formatMoney(lot.current_bid ?? lot.base_price, sym)}
              </motion.p>
            </AnimatePresence>
            <div className="mt-[1.6vh] h-[6vh]">
              {leader ? (
                <motion.div key={leader.id} initial={reduce ? false : { opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-4">
                  <TeamCrest name={leader.name} shortName={leader.short_name} logoPath={leader.logo_path} primary={leader.primary_color} secondary={leader.secondary_color} className="size-[9vh] text-[2.4vh]" />
                  <span className="font-display text-[5vh] font-bold" style={{ color: lighten(leader.primary_color) }}>{leader.name}</span>
                </motion.div>
              ) : (
                <p className="text-[2.6vh] text-steel">Waiting for the opening bid</p>
              )}
            </div>
          </div>
          <BigClock seconds={seconds} paused={state.auction.status === "paused"} />
        </div>
      </div>
    </div>
  );
}

function PhotoFrame({ path, name, color }: { path: string | null; name: string; color?: string }) {
  const url = usePlayerPhoto(path);
  return (
    <div className="relative mx-auto aspect-[4/5] h-[54vh] max-w-full overflow-hidden rounded-[2vh] border border-white/10 bg-gradient-to-b from-night-3 to-ink shadow-[0_4vh_10vh_-2vh_rgba(0,0,0,0.8)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={name} className="size-full object-cover" /> : <span className="flex size-full items-center justify-center font-display text-[16vh] font-black text-white/15" aria-hidden>{initials(name)}</span>}
      <div className="absolute inset-x-0 bottom-0 h-[0.8vh]" style={{ background: color ?? "var(--color-gold)" }} />
    </div>
  );
}

function BigClock({ seconds, paused }: { seconds: number | null; paused: boolean }) {
  if (seconds === null) return null;
  const urgent = seconds <= 5 && !paused;
  return (
    <div className={cn("flex size-[19vh] shrink-0 flex-col items-center justify-center rounded-full border-[0.6vh] transition-colors", urgent ? "border-danger text-danger" : "border-gold/70 text-paper")} role="timer" aria-label={`${seconds} seconds`}>
      <span className={cn("font-display text-[8vh] font-black leading-none tabular", urgent && "animate-pulse")}>{seconds}</span>
      <span className="text-[1.6vh] text-steel">{paused ? "Paused" : seconds === 0 ? "Time" : "seconds"}</span>
    </div>
  );
}

function Interval({ state, sym, record, sales }: { state: RoomState; sym: string; record: AuctionRecord | null; sales: RecentSale[] }) {
  const s = state.auction.status;
  const reduce = useReducedMotion();
  const top = record ? sales.find((x) => x.id === record.lotId) : null;
  return (
    <div className="mx-auto w-full max-w-[86vw] text-center">
      <p className="font-display text-[9vh] font-black leading-none">
        {s === "scheduled" ? "The auction begins shortly" : s === "completed" ? "The auction has concluded" : s === "paused" ? "Short break" : state.auction.format === "category_draw" ? "Next category coming up" : state.counts.queued ? "Next player coming up" : "Final call for unsold players"}
      </p>
      {s === "scheduled" && <p className="mt-[3vh] text-[3vh] text-mist">{state.counts.total} players. {state.teams.length} teams. One night.</p>}
      {s !== "scheduled" && sales.length > 0 && (
        <div className="mt-[5vh] grid grid-cols-[1fr_1.25fr] items-stretch gap-[3vw] text-left">
          {record && (
            <motion.div initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
              className="relative overflow-hidden rounded-[2vh] border border-gold/60 bg-gradient-to-br from-gold/20 via-night-2 to-ink p-[3vh] shadow-[0_0_6vh_-1vh_rgba(212,165,55,0.45)]">
              <p className="flex items-center gap-[0.6vw] font-display text-[2.6vh] font-bold text-gold-light"><Crown className="size-[3vh]" aria-hidden /> Most expensive so far</p>
              <p className="mt-[2vh] font-display text-[6vh] font-black leading-none">{record.player}</p>
              <p className="mt-[1.4vh] font-display text-[9vh] font-black leading-none text-metal tabular">{formatMoney(record.price, sym)}</p>
              {top && <p className="mt-[1.4vh] font-display text-[3.2vh] font-bold" style={{ color: lighten(top.color) }}>{top.team}</p>}
            </motion.div>
          )}
          <div className={cn(!record && "col-span-2")}>
            <p className="font-display text-[2.6vh] font-bold text-mist">Latest sales</p>
            <ul className="mt-[1.4vh] space-y-[1vh]">
              {sales.map((x, i) => (
                <motion.li key={x.id} initial={reduce ? false : { opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduce ? 0 : 0.1 * i, duration: 0.45 }}
                  className="flex items-center gap-[1vw] rounded-[1.2vh] border border-white/10 bg-white/[0.04] px-[1.2vw] py-[1.2vh]">
                  <span aria-hidden className="h-[4.5vh] w-[0.5vh] shrink-0 rounded-full" style={{ background: x.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[3vh] font-bold leading-tight">{x.player}</span>
                    <span className="block truncate text-[2vh]" style={{ color: lighten(x.color) }}>{x.team}{x.assigned && <span className="text-steel">, at the average price</span>}</span>
                  </span>
                  <span className="font-display text-[3.6vh] font-black tabular text-gold-light">{formatMoney(x.price, sym)}</span>
                </motion.li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function PurseStrip({ state, sym }: { state: RoomState; sym: string }) {
  const leaderId = state.current?.lot.current_team_id;
  const reduce = useReducedMotion();
  return (
    <footer className="relative z-10 border-t border-white/10 bg-ink/75 px-[2vw] py-[1.4vh] backdrop-blur">
      <ul className="grid gap-[1.2vw]" style={{ gridTemplateColumns: `repeat(${Math.max(1, state.teams.length)}, minmax(0, 1fr))` }}>
        {state.teams.map((t) => {
          const leading = leaderId === t.id;
          const left = t.initial_purse > 0 ? Math.max(0, Math.min(1, t.purse_remaining / t.initial_purse)) : 0;
          const low = left < 0.2;
          return (
            <li key={t.id} className={cn("relative overflow-hidden rounded-[1.4vh] border px-[1vw] py-[1vh] transition-[background-color,border-color,box-shadow] duration-500",
              leading ? "border-gold bg-gold/15 shadow-[0_0_4vh_-0.5vh_rgba(212,165,55,0.7)]" : "border-white/10 bg-white/[0.03]")}>
              <div aria-hidden className="absolute inset-x-0 top-0 h-[0.5vh]" style={{ background: t.primary_color }} />
              <div className="flex items-center gap-[0.9vw]">
                <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-[10vh] shrink-0 text-[2.6vh]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate font-display text-[3.2vh] font-bold leading-tight">{t.name}</p>
                    {leading && (
                      <motion.span initial={reduce ? false : { scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                        className="shrink-0 rounded-full bg-gold px-[0.6vw] py-[0.2vh] text-[1.5vh] font-bold text-ink">Leading</motion.span>
                    )}
                  </div>
                  <CountingMoney value={t.purse_remaining} sym={sym}
                    className={cn("block font-display text-[5vh] font-black leading-[1.05] tabular", low ? "text-ember" : "text-gold-light")} />
                </div>
              </div>
              <div className="mt-[0.8vh] h-[0.8vh] overflow-hidden rounded-full bg-white/10" aria-hidden>
                <motion.div className={cn("h-full rounded-full", low ? "bg-ember" : "bg-metal")} initial={false} animate={{ width: `${left * 100}%` }} transition={{ duration: reduce ? 0 : 1.1, ease: [0.2, 0.8, 0.2, 1] }} />
              </div>
              <p className="mt-[0.6vh] flex justify-between text-[1.7vh] tabular text-mist">
                <span>Purse left</span>
                <span>{t.players_bought}/{t.squad_limit} players</span>
              </p>
            </li>
          );
        })}
      </ul>
    </footer>
  );
}

function Splash({ last, sym, draw, category, logoUrl, topSale, sound }: { last: NonNullable<RoomState["last_closed"]>; sym: string; draw: boolean; category?: string; logoUrl: string | null; topSale: boolean; sound?: SceneSound | null }) {
  const reduce = useReducedMotion();
  const sold = last.status === "sold";
  useSoldSound(sold ? sound : null, !last.assigned);
  const url = usePlayerPhoto(last.player.photo_path);
  return (
    <motion.div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/85 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}
      role="status" aria-live="assertive">
      {sold && last.team && <div aria-hidden className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(60% 60% at 50% 45%, ${last.team.primary_color}, transparent 70%)` }} />}
      {sold && !reduce && <SoldLights color={last.team?.primary_color ?? "#d4a537"} />}
      {sold && <Confetti seed={last.lot_id} colors={["#f3d27a", "#d4a537", "#fff3c9", last.team?.primary_color ?? "#ff6a13", last.team?.secondary_color ?? "#ffffff"]} count={topSale ? 110 : 60} />}
      <motion.div className="relative flex flex-col items-center text-center"
        animate={sold && !reduce ? { x: [0, 0, -14, 11, -7, 4, 0] } : undefined} transition={{ duration: 0.6, times: [0, 0.42, 0.52, 0.64, 0.76, 0.88, 1], ease: "easeOut" }}>
        {sold && <KplSting logoUrl={logoUrl} className="mb-[2vh] h-[14vh]" />}
        <div className="relative">
          {/* A ring of light bursts out as the SOLD stamp lands. */}
          {sold && !reduce && (
            <motion.span aria-hidden className="absolute left-1/2 top-1/2 aspect-square w-[60vh] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1vh] border-gold-light"
              initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: [0.2, 0.2, 1.8], opacity: [0, 0.9, 0] }} transition={{ duration: 0.9, times: [0, 0.3, 1], delay: 0.1, ease: "easeOut" }} />
          )}
          <motion.p initial={reduce ? false : { scale: sold ? 3.2 : 2.2, opacity: 0, rotate: -12 }} animate={{ scale: 1, opacity: 1, rotate: -4 }} transition={sold ? { type: "spring", stiffness: 420, damping: 20, delay: 0.1 } : { type: "spring", stiffness: 260, damping: 18, delay: 0.1 }}
            className={cn("relative inline-block overflow-hidden rounded-[1.5vh] border-[0.8vh] px-[3vw] font-display text-[20vh] font-black leading-[1.05]", sold ? "border-gold text-metal shadow-[0_0_8vh_rgba(243,210,122,0.35)]" : "border-steel text-steel")}>
            {sold ? "SOLD" : draw ? "GARAGE" : "UNSOLD"}
            {/* A shine runs across the gold. */}
            {sold && !reduce && (
              <motion.span aria-hidden className="absolute inset-y-0 w-[35%] -skew-x-12 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                initial={{ left: "-50%" }} animate={{ left: "150%" }} transition={{ duration: 0.9, delay: 0.7, repeat: 2, repeatDelay: 1.6, ease: "easeInOut" }} />
            )}
          </motion.p>
        </div>
        <motion.div initial={reduce ? false : { opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.5 }} className="mt-[4vh] flex items-center justify-center gap-[2vw]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && (
            <motion.img src={url} alt="" initial={reduce ? false : { scale: 0.4, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 220, damping: 14, delay: 0.55 }}
              className="size-[18vh] rounded-full border-[0.5vh] object-cover"
              style={{ borderColor: sold && last.team ? last.team.primary_color : "rgba(255,255,255,0.2)", boxShadow: sold && last.team ? `0 0 5vh ${last.team.primary_color}` : undefined }} />
          )}
          <div className="text-left">
            <p className="font-display text-[7vh] font-black leading-none">{last.player.full_name}</p>
            {sold && last.team ? (
              <p className="mt-[1.4vh] flex items-center gap-3 font-display text-[4.4vh] font-bold">
                <TeamCrest name={last.team.name} shortName={last.team.short_name} logoPath={last.team.logo_path} primary={last.team.primary_color} secondary={last.team.secondary_color} className="size-[10vh] text-[2.6vh]" />
                <span>{last.team.name}</span><CountUp to={last.sold_price ?? 0} sym={sym} className="text-gold-light tabular" />
              </p>
            ) : (
              <p className="mt-[1.4vh] text-[3vh] text-steel">{draw ? `No bid. Back after the rest of ${category ?? "the category"}.` : "May return later in the auction"}</p>
            )}
            {sold && topSale && (
              <motion.p initial={reduce ? false : { opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.9, type: "spring", stiffness: 260, damping: 16 }}
                className="mt-[1.6vh] inline-flex rounded-full bg-metal px-[1.2vw] py-[0.6vh] font-display text-[2.6vh] font-black text-ink">Most expensive player of the auction</motion.p>
            )}
            {sold && last.assigned && <p className="mt-[1.2vh] text-[2.8vh] text-mist">Last {category ? `${category} ` : ""}player, at the average price</p>}
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

/** Stadium lights sweeping across behind the SOLD card, in gold and the team's colour. */
function SoldLights({ color }: { color: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {[0, 1, 2, 3].map((i) => (
        <motion.div key={i} className="absolute top-[-30vh] h-[160vh] w-[14vw] blur-[2.5vh]"
          style={{ background: `linear-gradient(to bottom, transparent, ${i % 2 ? color : "#f3d27a"}66, transparent)`, left: `${12 + i * 24}%`, transformOrigin: "50% 0%" }}
          initial={{ rotate: i % 2 ? 28 : -28, opacity: 0 }} animate={{ rotate: i % 2 ? [28, -22, 28] : [-28, 22, -28], opacity: [0, 0.9, 0.6] }}
          transition={{ duration: 5, delay: i * 0.12, ease: "easeInOut", opacity: { duration: 0.8, delay: 0.2 + i * 0.1 } }} />
      ))}
    </div>
  );
}

/** The sold price counting up from zero, like a scoreboard. */
function CountUp({ to, sym, className }: { to: number; sym: string; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? to : 0);
  useEffect(() => {
    if (reduce) return;
    const start = performance.now() + 700;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / 1100));
      setShown(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, reduce]);
  return <span className={className}>{formatMoney(reduce ? to : shown, sym)}</span>;
}

/**
 * The gavel and the "Sold!" voice when a player is sold (the voice only for a
 * real sale, not a player given at the average price). Starts
 * once when the SOLD card appears, a little late if the recordings were still
 * loading, and fades out if the card closes first.
 */
function useSoldSound(sound: SceneSound | null | undefined, voice: boolean) {
  const latest = useRef(sound);
  useEffect(() => { latest.current = sound; });
  const on = Boolean(sound);
  const ready = Boolean(sound?.samples.gavel);
  const master = useRef<GainNode | null>(null);
  useEffect(() => {
    if (!on || master.current) return;
    // On the first sale after sound is turned on, give the recordings a moment to load.
    const t = window.setTimeout(() => {
      const cur = latest.current;
      if (!cur || master.current) return;
      cur.duck(true);
      master.current = scheduleSoldSound(cur.ctx, cur.ctx.destination, cur.ctx.currentTime + 0.02, cur.samples, voice);
    }, ready ? 0 : 700);
    return () => window.clearTimeout(t);
  }, [on, ready, voice]);
  // Fade out if the SOLD card closes while a sound is still going.
  useEffect(() => () => {
    const m = master.current, cur = latest.current;
    if (!m) return;
    if (cur) m.gain.setTargetAtTime(0, cur.ctx.currentTime, 0.25);
    window.setTimeout(() => m.disconnect(), 1500);
    cur?.duck(false);
  }, []);
}

function FullscreenButton() {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <button className="rounded-full p-2 text-steel hover:bg-white/10 hover:text-paper" aria-label="Full screen" title="Full screen"
      onClick={() => { document.documentElement.requestFullscreen?.().then(() => setHidden(true)).catch(() => {}); document.addEventListener("fullscreenchange", () => !document.fullscreenElement && setHidden(false), { once: true }); }}>
      <Maximize className="size-[2.4vh]" />
    </button>
  );
}

/** Make dark team colours readable as text on the navy stage. */
function lighten(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum > 0.45) return hex;
  const mix = (c: number) => Math.round(c + (255 - c) * (0.45 - lum + 0.15));
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

/** A category on the board: its players and who has taken whom. */
function CategoryBoard({ board, sym }: { board: RoomBoard; sym: string }) {
  const reduce = useReducedMotion();
  const bowl = board.lots.filter((l) => l.status === "queued").length;
  const garage = board.lots.filter((l) => l.status === "unsold").length;
  const cols = Math.min(Math.max(board.lots.length, 1), 6);
  return (
    <div className="w-full pt-[2vh]">
      <div className="flex items-end justify-between gap-[3vw]">
        <div className="min-w-0">
          <motion.h1 key={board.category.id} initial={reduce ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }}
            className="font-display text-[8vh] font-black leading-none tracking-tight" style={{ color: lighten(board.category.color) }}>{board.category.name}</motion.h1>
          <p className="mt-[1.2vh] text-[2.6vh] text-mist">
            Base price <b className="font-display text-paper tabular">{formatMoney(board.category.base_price, sym)}</b>
            {board.cap === 1 && <>. One player for each team</>}
            {board.average !== null && <>. Average so far <b className="font-display text-gold-light tabular">{formatMoney(board.average, sym)}</b></>}
          </p>
        </div>
        <p className="shrink-0 text-right text-[2.2vh] text-steel">
          {board.last_player ? <span className="text-gold-light">Last player, last team</span> : bowl ? `${bowl} chit${bowl === 1 ? "" : "s"} in the bowl` : garage ? `${garage} in the garage` : "Category complete"}
        </p>
      </div>

      <ul className="mt-[3vh] grid gap-[2vw]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {board.lots.map((l, i) => (
          <motion.li key={l.id} initial={reduce ? false : { opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: reduce ? 0 : 0.08 * i }}>
            <BoardCard lot={l} color={board.category.color} sym={sym} />
          </motion.li>
        ))}
      </ul>

      {board.last_player ? (
        <p className="mt-[4vh] text-center font-display text-[4vh] font-bold">
          {board.last_player.player_name} goes to <span className="text-gold-light">{board.last_player.team_name}</span> for {formatMoney(board.last_player.price, sym)}
          {board.last_player.from_average && <span className="block text-[2.4vh] font-normal text-mist">the average paid for the other {board.category.name} players</span>}
        </p>
      ) : board.open_teams.length > 0 && (
        <div className="mt-[4vh] flex flex-wrap items-center justify-center gap-[1.6vw]">
          <span className="text-[2.2vh] text-steel">Still to pick</span>
          {board.open_teams.map((t) => (
            <span key={t.id} className="flex items-center gap-[0.6vw] rounded-full bg-white/5 py-[0.5vh] pl-[0.5vh] pr-[1vw] ring-1 ring-white/10">
              <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.primary_color} className="size-[6vh] text-[1.6vh]" />
              <span className="font-display text-[2.8vh] font-bold">{t.name}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function BoardCard({ lot, color, sym }: { lot: BoardLot; color: string; sym: string }) {
  const url = usePlayerPhoto(lot.player.photo_path);
  const sold = lot.status === "sold";
  const garage = lot.status === "unsold";
  return (
    <div className={cn("relative overflow-hidden rounded-[1.6vh] border bg-gradient-to-b from-night-3 to-ink", sold ? "border-white/10" : garage ? "border-danger/40" : "border-white/15")}>
      <div className="relative aspect-[4/5] max-h-[34vh] w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className={cn("size-full object-cover", (sold || garage) && "grayscale-[60%] opacity-60")} />
          : <span className="flex size-full items-center justify-center font-display text-[10vh] font-black text-white/15" aria-hidden>{initials(lot.player.full_name)}</span>}
        {garage && <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-6 rounded-[0.8vh] border-[0.4vh] border-danger px-[1vw] font-display text-[4vh] font-black text-danger">GARAGE</span>}
        {sold && lot.team && (
          <div className="absolute inset-x-0 bottom-0 p-[1.2vh]" style={{ background: `linear-gradient(transparent, ${lot.team.primary_color}ee)` }}>
            <p className="truncate font-display text-[2.6vh] font-black leading-tight">{lot.team.name}</p>
            <p className="font-display text-[2.4vh] font-bold tabular text-gold-light">{formatMoney(lot.sold_price, sym)}{lot.assigned && <span className="ml-2 text-[1.6vh] font-normal text-paper/80">average</span>}</p>
          </div>
        )}
        {lot.status === "live" && <span className="absolute inset-0 ring-[0.5vh] ring-inset ring-gold" aria-hidden />}
      </div>
      <div className="h-[0.6vh]" style={{ background: color }} />
      <div className="px-[1vw] py-[1.2vh]">
        <p className="truncate font-display text-[2.8vh] font-bold leading-tight">{lot.player.full_name}</p>
        <p className="truncate text-[1.8vh] text-steel">{lot.player.playing_role ? label(lot.player.playing_role) : "Player"}</p>
      </div>
    </div>
  );
}

/** The chit draw: names shuffle, slow down and land on the drawn player. */
function ChitDraw({ board, pickedLot, pickedName, garage }: { board: RoomBoard; pickedLot: string; pickedName: string; garage: boolean }) {
  const reduce = useReducedMotion();
  const pool = board.lots.filter((l) => l.id === pickedLot || l.status === (garage ? "unsold" : "queued")).map((l) => l.player.full_name);
  const [step, setStep] = useState(0);
  const total = reduce || pool.length < 2 ? 0 : 14;
  useEffect(() => {
    if (step >= total) return;
    // Each name stays a little longer than the last, like a wheel slowing down.
    const t = setTimeout(() => setStep((n) => n + 1), 60 + step * step * 1.6);
    return () => clearTimeout(t);
  }, [step, total]);
  const done = step >= total;
  const others = pool.filter((n) => n !== pickedName);
  const shown = done || !others.length ? pickedName : others[step % others.length];
  return (
    <motion.div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-ink" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}
      role="status" aria-live="assertive" aria-label={`Chit drawn: ${pickedName}`}>
      <div aria-hidden className="absolute inset-0 opacity-30" style={{ background: `radial-gradient(50% 50% at 50% 50%, ${board.category.color}, transparent 70%)` }} />
      <p className="relative text-[3vh] text-mist">{garage ? `${board.category.name}: drawing from the garage` : `${board.category.name}: drawing a chit`}</p>
      <div className={cn("relative mt-[3vh] rounded-[2vh] border-[0.5vh] bg-paper px-[4vw] py-[3vh] text-ink shadow-[0_4vh_10vh_-2vh_rgba(0,0,0,0.8)] transition-transform", done ? "rotate-0 scale-100" : "-rotate-2 scale-95")}
        style={{ borderColor: board.category.color }}>
        <p aria-hidden className="font-display text-[11vh] font-black leading-none tracking-tight">{shown}</p>
      </div>
      <p className={cn("relative mt-[3vh] text-[3vh] font-semibold text-gold-light transition-opacity duration-500", done ? "opacity-100" : "opacity-0")}>Up for auction</p>
    </motion.div>
  );
}
