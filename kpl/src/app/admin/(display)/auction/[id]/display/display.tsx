"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Maximize } from "lucide-react";
import { KplCrest } from "@/components/brand/logo";
import { TeamCrest } from "@/components/public/team-crest";
import { cn } from "@/components/ui/cn";
import { useAuctionRoom, useCountdown, usePlayerPhoto, useTicker } from "@/components/admin/auction/live";
import { formatMoney, initials } from "@/lib/format";
import { label } from "@/lib/labels";
import type { BoardLot, RoomBoard, RoomState } from "@/app/admin/(console)/auction/actions";

const SPLASH_MS = 9000;
/** How long the chit-draw reveal plays before the player spotlight. */
const DRAW_MS = 4200;

export function AuctionDisplay({ auctionId, title, brand, logoUrl, venue }: { auctionId: string; title: string; brand: string; logoUrl: string | null; venue: string | null }) {
  const { state, error, serverNow, stale } = useAuctionRoom(auctionId);
  const seconds = useCountdown(state, serverNow);
  const now = useTicker();
  const sym = state?.settings.currency_symbol ?? "₹";
  const cur = state?.current ?? null;
  const last = state?.last_closed ?? null;
  // Show the SOLD / UNSOLD moment for a few seconds after a lot closes,
  // unless the next player is already on the block.
  const splash = last && !cur && now > 0 && serverNow() - new Date(last.closed_at).getTime() < SPLASH_MS ? last : null;
  const draw = state?.auction.format === "category_draw";
  const board = state?.board ?? null;
  // Play the chit draw when the player on the block was just drawn.
  const chit = state?.events.find((e) => e.event_type === "chit_drawn");
  const drawing = draw && cur && chit && chit.data.lot_id === cur.lot.id && now > 0 && serverNow() - new Date(chit.created_at).getTime() < DRAW_MS ? chit : null;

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
          <FullscreenButton />
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 items-center px-[3vw]">
        {!state ? (
          <p className="w-full text-center text-[3vh] text-steel">{error ?? "Connecting…"}</p>
        ) : cur ? (
          <Spotlight state={state} seconds={seconds} sym={sym} />
        ) : draw && board && (state.auction.status === "live" || state.auction.status === "paused") ? (
          <CategoryBoard board={board} sym={sym} />
        ) : (
          <Interval state={state} sym={sym} />
        )}
      </main>

      {state && <PurseStrip state={state} sym={sym} />}
      {stale && <p className="absolute bottom-[14vh] left-1/2 z-20 -translate-x-1/2 rounded-full bg-danger/90 px-4 py-1 text-[1.6vh]">Reconnecting…</p>}
      <AnimatePresence>{splash && <Splash key={splash.lot_id} last={splash} sym={sym} draw={draw} category={board?.category.id === splash.category_id ? board?.category.name : undefined} />}</AnimatePresence>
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

function Spotlight({ state, seconds, sym }: { state: RoomState; seconds: number | null; sym: string }) {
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
    <div className="grid w-full grid-cols-[34vw_1fr] items-center gap-[3vw]">
      <motion.div key={lot.id + lot.round} initial={reduce ? false : { opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
        <PhotoFrame path={player.photo_path} name={player.full_name} color={cur.category?.color} />
      </motion.div>
      <div className="min-w-0">
        <div className="flex items-center gap-4 text-[2.1vh] text-mist">
          {cur.category && <span className="rounded-md px-3 py-1 font-display text-[2.3vh] font-bold text-ink" style={{ background: cur.category.color }}>{cur.category.name}</span>}
          <span>Lot {lot.sequence}</span>
          {lot.round > 1 && <span className="text-ember">Round {lot.round}</span>}
          <span className="font-mono text-steel">{player.registration_id}</span>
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
          <div className="min-w-0 flex-1">
            <p className="text-[2.1vh] text-steel">{lot.current_bid === null ? "Base price" : "Current bid"}</p>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p key={lot.current_bid ?? "base"} initial={reduce ? false : { opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -30 }} transition={{ duration: 0.35 }}
                className={cn("font-display text-[13vh] font-black leading-none tabular", lot.current_bid === null ? "text-paper/80" : "text-metal")}>
                {formatMoney(lot.current_bid ?? lot.base_price, sym)}
              </motion.p>
            </AnimatePresence>
            <div className="mt-[1.6vh] h-[6vh]">
              {leader ? (
                <motion.div key={leader.id} initial={reduce ? false : { opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-4">
                  <TeamCrest name={leader.name} shortName={leader.short_name} logoPath={leader.logo_path} primary={leader.primary_color} secondary={leader.secondary_color} className="size-[6vh] text-[1.8vh]" />
                  <span className="font-display text-[4vh] font-bold" style={{ color: lighten(leader.primary_color) }}>{leader.name}</span>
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
    <div className="relative aspect-[4/5] max-h-[62vh] w-full overflow-hidden rounded-[2vh] border border-white/10 bg-gradient-to-b from-night-3 to-ink shadow-[0_4vh_10vh_-2vh_rgba(0,0,0,0.8)]">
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

function Interval({ state, sym }: { state: RoomState; sym: string }) {
  const s = state.auction.status;
  const top = [...state.teams].sort((a, b) => b.purse_spent - a.purse_spent);
  const last = state.last_closed;
  return (
    <div className="mx-auto w-full max-w-[80vw] text-center">
      <p className="font-display text-[9vh] font-black leading-none">
        {s === "scheduled" ? "The auction begins shortly" : s === "completed" ? "The auction has concluded" : s === "paused" ? "Short break" : state.auction.format === "category_draw" ? "Next category coming up" : state.counts.queued ? "Next player coming up" : "Final call for unsold players"}
      </p>
      {last && s !== "scheduled" && (
        <p className="mt-[3vh] text-[2.8vh] text-mist">
          Last: <span className="text-paper">{last.player.full_name}</span> {last.status === "sold" ? <>to <span className="text-gold-light">{last.team?.name}</span> for {formatMoney(last.sold_price, sym)}{last.assigned && " (average price)"}</> : "unsold"}
        </p>
      )}
      {s !== "scheduled" && state.counts.sold > 0 && (
        <div className="mx-auto mt-[6vh] grid max-w-[70vw] grid-cols-2 gap-x-[4vw] gap-y-[1.6vh] text-left lg:grid-cols-3">
          {top.map((t) => (
            <div key={t.id} className="flex items-center gap-3">
              <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-[5vh] text-[1.4vh]" />
              <div><p className="font-display text-[2.6vh] font-bold leading-tight">{t.name}</p><p className="text-[1.8vh] text-steel">{t.players_bought} players, {formatMoney(t.purse_spent, sym)} spent</p></div>
            </div>
          ))}
        </div>
      )}
      {s === "scheduled" && <p className="mt-[3vh] text-[3vh] text-mist">{state.counts.total} players. {state.teams.length} teams. One night.</p>}
    </div>
  );
}

function PurseStrip({ state, sym }: { state: RoomState; sym: string }) {
  const leaderId = state.current?.lot.current_team_id;
  return (
    <footer className="relative z-10 border-t border-white/10 bg-ink/70 px-[2vw] py-[1.6vh] backdrop-blur">
      <ul className="grid gap-[1vw]" style={{ gridTemplateColumns: `repeat(${Math.max(1, state.teams.length)}, minmax(0, 1fr))` }}>
        {state.teams.map((t) => (
          <li key={t.id} className={cn("flex items-center gap-[0.8vw] rounded-[1vh] px-[0.8vw] py-[0.8vh] transition-colors", leaderId === t.id ? "bg-gold/15 ring-1 ring-gold/60" : "")}>
            <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-[4.6vh] shrink-0 text-[1.3vh]" />
            <div className="min-w-0">
              <p className="truncate font-display text-[2.2vh] font-bold leading-tight">{t.short_name}</p>
              <p className="truncate text-[1.7vh] tabular text-mist">{formatMoney(t.purse_remaining, sym)}<span className="text-steel">, {t.players_bought}/{t.squad_limit}</span></p>
            </div>
          </li>
        ))}
      </ul>
    </footer>
  );
}

function Splash({ last, sym, draw, category }: { last: NonNullable<RoomState["last_closed"]>; sym: string; draw: boolean; category?: string }) {
  const reduce = useReducedMotion();
  const sold = last.status === "sold";
  const url = usePlayerPhoto(last.player.photo_path);
  return (
    <motion.div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/85 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}
      role="status" aria-live="assertive">
      {sold && last.team && <div aria-hidden className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(60% 60% at 50% 45%, ${last.team.primary_color}, transparent 70%)` }} />}
      <div className="relative text-center">
        <motion.p initial={reduce ? false : { scale: 2.2, opacity: 0, rotate: -6 }} animate={{ scale: 1, opacity: 1, rotate: -4 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }}
          className={cn("inline-block rounded-[1.5vh] border-[0.8vh] px-[3vw] font-display text-[20vh] font-black leading-[1.05]", sold ? "border-gold text-metal" : "border-steel text-steel")}>
          {sold ? "SOLD" : draw ? "GARAGE" : "UNSOLD"}
        </motion.p>
        <motion.div initial={reduce ? false : { opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.5 }} className="mt-[4vh] flex items-center justify-center gap-[2vw]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="" className="size-[16vh] rounded-full border-[0.4vh] border-white/20 object-cover" />}
          <div className="text-left">
            <p className="font-display text-[7vh] font-black leading-none">{last.player.full_name}</p>
            {sold && last.team ? (
              <p className="mt-[1.4vh] flex items-center gap-3 font-display text-[4.4vh] font-bold">
                <TeamCrest name={last.team.name} shortName={last.team.short_name} logoPath={last.team.logo_path} primary={last.team.primary_color} secondary={last.team.secondary_color} className="size-[6vh] text-[1.8vh]" />
                <span>{last.team.name}</span><span className="text-gold-light tabular">{formatMoney(last.sold_price, sym)}</span>
              </p>
            ) : (
              <p className="mt-[1.4vh] text-[3vh] text-steel">{draw ? `No bid. Back after the rest of ${category ?? "the category"}.` : "May return later in the auction"}</p>
            )}
            {sold && last.assigned && <p className="mt-[1.2vh] text-[2.8vh] text-mist">Last {category ? `${category} ` : ""}player, at the average price</p>}
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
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
              <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.primary_color} className="size-[4vh] text-[1.2vh]" />
              <span className="font-display text-[2.2vh] font-bold">{t.short_name}</span>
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
            <p className="font-display text-[2.8vh] font-black leading-none">{lot.team.short_name}</p>
            <p className="font-display text-[2.4vh] font-bold tabular text-gold-light">{formatMoney(lot.sold_price, sym)}{lot.assigned && <span className="ml-2 text-[1.6vh] font-normal text-paper/80">average</span>}</p>
          </div>
        )}
        {lot.status === "live" && <span className="absolute inset-0 ring-[0.5vh] ring-inset ring-gold" aria-hidden />}
      </div>
      <div className="h-[0.6vh]" style={{ background: color }} />
      <div className="px-[1vw] py-[1.2vh]">
        <p className="truncate font-display text-[2.8vh] font-bold leading-tight">{lot.player.full_name}</p>
        <p className="truncate text-[1.8vh] text-steel">{lot.player.playing_role ? label(lot.player.playing_role) : lot.player.registration_id}</p>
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
