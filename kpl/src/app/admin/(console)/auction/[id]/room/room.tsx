"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Gavel, Minus, MonitorPlay, Pause, Play, Plus, RotateCcw, Square, Timer, Undo2, UserX, Ban, Shuffle, UserCheck, Users } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge, LiveDot } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, Input, Select } from "@/components/ui/field";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";
import { TeamCrest } from "@/components/public/team-crest";
import { useAuctionRoom, useCountdown, usePlayerPhoto } from "@/components/admin/auction/live";
import { getBrowserClient } from "@/lib/supabase/client";
import { formatMoney, formatTime, initials } from "@/lib/format";
import { label } from "@/lib/labels";
import { roomCommand, type BoardLot, type RoomBoard, type RoomCommand, type RoomState, type RoomTeam } from "../../actions";

type Pending =
  | { kind: "sell" } | { kind: "unsold" } | { kind: "undo" } | { kind: "withdraw" } | { kind: "end" }
  | { kind: "open"; lot: string; name: string } | { kind: "reauction"; lot: string; name: string }
  | { kind: "last" } | { kind: "assign"; lot: BoardLot };

export function ControlRoom({ auctionId, name, canManagePool, oneEachIds = [] }: { auctionId: string; name: string; canManagePool: boolean; oneEachIds?: string[] }) {
  const { state, error, refresh, serverNow, stale, realtime } = useAuctionRoom(auctionId);
  const [busy, start] = useTransition();
  const [pending, setPending] = useState<Pending | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const seconds = useCountdown(state, serverNow);

  const cur = state?.current ?? null;
  const lot = cur?.lot ?? null;
  const sym = state?.settings.currency_symbol ?? "₹";
  const status = state?.auction.status;
  const running = status === "live" || status === "paused";
  const live = status === "live";
  const draw = state?.auction.format === "category_draw";
  const board = state?.board ?? null;
  const leader = lot?.current_team_id ? state!.teams.find((t) => t.id === lot.current_team_id) : null;
  // Keep the bid amount in step with the server: reset it when the minimum moves.
  const minNext = cur?.min_next_bid ?? null;
  const [amountFor, setAmountFor] = useState<string | null>(null);
  const key = lot ? `${lot.id}:${lot.round}:${lot.current_bid}` : null;
  // What the auctioneer is typing in the amount box, kept as text while they type.
  const [draft, setDraft] = useState<string | null>(null);
  if (key !== amountFor) { setAmountFor(key); setAmount(minNext); setDraft(null); }
  const bidAmount = amount ?? minNext ?? 0;
  const tooLow = minNext !== null && bidAmount < minNext;
  const step = (to: number) => { setDraft(null); setAmount(to); };
  const clockOut = Boolean(state?.settings.block_bids_after_timer && live && seconds === 0);

  const send = (cmd: RoomCommand, ok?: string, after?: () => void) => start(async () => {
    const r = await roomCommand(cmd);
    await refresh();
    if (r.ok) { if (ok) toast.success(ok); after?.(); } else toast.error(r.error);
  });
  const bid = (team: RoomTeam) => lot && send({ cmd: "bid", lot: lot.id, team: team.id, amount: bidAmount, expected: lot.current_bid });

  if (!state) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-steel" role="status">
        {error ? <div className="text-center"><p className="text-danger">{error}</p><Button className="mt-4" onClick={refresh}>Try again</Button></div> : "Connecting to the auction…"}
      </div>
    );
  }

  const squadsOn = state.auction.display_view === "squads";

  const teamBlock = (t: RoomTeam): string | null => {
    if (!lot || lot.status !== "live") return "No player on the block";
    if (!live) return "Auction paused";
    if (clockOut) return "Clock has run out";
    if (lot.current_team_id === t.id) return "Highest bidder";
    if (t.category_full) return draw ? "Already has a player from this category" : "Category quota reached";
    if (t.players_bought >= t.squad_limit) return "Squad full";
    if (tooLow) return `Bid must be at least ${formatMoney(minNext!, sym)}`;
    if (bidAmount > t.max_bid) return `Can bid up to ${formatMoney(t.max_bid, sym)}`;
    return null;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl leading-none">{name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-steel">
            <Badge tone={live ? "ember" : status === "paused" ? "gold" : status === "completed" ? "success" : "info"}>{live && <LiveDot />}{label(status!)}</Badge>
            <span className={cn("inline-flex items-center gap-1.5", stale ? "text-danger" : "text-steel")} role="status">
              <span className={cn("size-2 rounded-full", stale ? "bg-danger" : "bg-success")} aria-hidden />
              {stale ? "Connection lost, retrying" : realtime ? "Live updates" : "Updating every 2 seconds"}
            </span>
            <span>Sold {state.counts.sold}</span><span>Unsold {state.counts.unsold}</span><span>Queued {state.counts.queued}</span>
            <span>Spent {formatMoney(state.counts.total_spent, sym)}</span>
          </div>
          {/* Big screen view: on the left, where notifications never cover it. */}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {squadsOn
              ? <Button onClick={() => send({ cmd: "squads", auction: auctionId, show: false }, "The big screen is back on the auction.")} disabled={busy}><Users className="size-4" aria-hidden /> Back to auction</Button>
              : <Button variant="subtle" onClick={() => send({ cmd: "squads", auction: auctionId, show: true }, "Squads are on the big screen.")} disabled={busy || lot?.status === "live"}><Users className="size-4" aria-hidden /> Show squads</Button>}
            <span className="text-sm text-steel">
              {squadsOn ? "The big screen is showing every team's squad. Drawing the next player switches it back by itself."
                : lot?.status === "live" ? "Sell this player or mark them unsold, then you can show the squads."
                : "Put every team's players and money left on the big screen."}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(status === "scheduled" || status === "completed") && <Button onClick={() => send({ cmd: "start", auction: auctionId }, "The auction is live.")} loading={busy} disabled={!state.counts.total}><Play className="size-4" aria-hidden /> {status === "completed" ? "Reopen auction" : "Start auction"}</Button>}
          {live && <Button variant="subtle" onClick={() => send({ cmd: "pause", auction: auctionId }, "Auction paused.")} disabled={busy}><Pause className="size-4" aria-hidden /> Pause</Button>}
          {status === "paused" && <Button onClick={() => send({ cmd: "resume", auction: auctionId }, "Auction resumed.")} disabled={busy}><Play className="size-4" aria-hidden /> Resume</Button>}
          {running && <Button variant="ghost" onClick={() => setPending({ kind: "end" })} disabled={busy}><Square className="size-4" aria-hidden /> End auction</Button>}
          <Link className={buttonClass("ghost", "md")} href={`/admin/auction/${auctionId}/display`} target="_blank"><MonitorPlay className="size-4" aria-hidden /> Big screen</Link>
          {canManagePool && <Link className={buttonClass("ghost", "md")} href={`/admin/auction/${auctionId}`}>Pool</Link>}
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-2 text-sm text-danger">{error}</p>}

      {draw && (
        <CategoryBar state={state} oneEachIds={oneEachIds} disabled={busy || !running || Boolean(cur)} sym={sym}
          onPick={(id) => send({ cmd: "set_category", auction: auctionId, category: id }, undefined)} />
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_25rem]">
        {/* Spotlight */}
        <Panel className="overflow-hidden">
          {cur && lot ? (
            <div className="grid gap-6 p-5 md:grid-cols-[11rem_minmax(0,1fr)]">
              <PlayerPhoto path={cur.player.photo_path} name={cur.player.full_name} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm text-steel">
                  <span className="font-mono">{cur.player.registration_id}</span>
                  {cur.category && <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-ink" style={{ background: cur.category.color }}>{cur.category.name}</span>}
                  {lot.round > 1 && <Badge tone="ember">Round {lot.round}</Badge>}
                  <span>Lot {lot.sequence}</span>
                </div>
                <h2 className="mt-1 font-display text-4xl leading-tight sm:text-5xl">{cur.player.full_name}</h2>
                <p className="mt-1 text-mist">
                  {[cur.player.playing_role && label(cur.player.playing_role), cur.player.batting_style && label(cur.player.batting_style), cur.player.bowling_style && label(cur.player.bowling_style)].filter(Boolean).join(", ")}
                </p>
                <p className="mt-0.5 text-sm text-steel">{[cur.player.age && `${cur.player.age} years`, cur.player.city, cur.player.skill_level && label(cur.player.skill_level), cur.player.experience_years !== null && `${cur.player.experience_years} years playing`].filter(Boolean).join(", ")}</p>

                <div className="mt-6 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="rounded-xl border border-line bg-ink/50 p-4">
                    <p className="text-sm text-steel">{lot.current_bid === null ? `Base price ${formatMoney(lot.base_price, sym)}` : "Current bid"}</p>
                    <p className={cn("mt-1 font-display tabular", lot.current_bid === null ? "text-3xl text-mist" : "text-5xl text-gold-light")} aria-live="polite">{lot.current_bid === null ? "Awaiting opening bid" : formatMoney(lot.current_bid, sym)}</p>
                    {leader && <p className="mt-2 flex items-center gap-2 text-lg"><span className="size-3 rounded-full" style={{ background: leader.primary_color }} aria-hidden />{leader.name}</p>}
                    <p className="mt-2 text-xs text-steel">{lot.bid_count} bid{lot.bid_count === 1 ? "" : "s"}. Next minimum {formatMoney(cur.min_next_bid, sym)} (step {formatMoney(cur.increment, sym)})</p>
                  </div>
                  <Clock seconds={seconds} paused={status === "paused"} total={lot.current_bid === null ? state.settings.lot_timer_seconds : state.settings.bid_timer_seconds} />
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button size="lg" disabled={busy || !leader} onClick={() => setPending({ kind: "sell" })}><Gavel className="size-5" aria-hidden /> {leader ? `Sell to ${leader.name} for ${formatMoney(lot.current_bid, sym)}` : "Sell"}</Button>
                  <Button variant="subtle" disabled={busy || lot.current_bid !== null} onClick={() => setPending({ kind: "unsold" })}><UserX className="size-4" aria-hidden /> Unsold</Button>
                  <Button variant="ghost" disabled={busy || lot.current_bid === null} onClick={() => setPending({ kind: "undo" })}><Undo2 className="size-4" aria-hidden /> Undo last bid</Button>
                  <Button variant="ghost" disabled={busy || !live} onClick={() => send({ cmd: "reset_timer", auction: auctionId }, "Clock restarted.")}><Timer className="size-4" aria-hidden /> Restart clock</Button>
                  <Button variant="ghost" disabled={busy || lot.current_bid !== null} onClick={() => setPending({ kind: "withdraw" })}><Ban className="size-4" aria-hidden /> Withdraw</Button>
                </div>
              </div>
            </div>
          ) : draw ? (
            <DrawSpotlight state={state} sym={sym} busy={busy}
              onDraw={() => send({ cmd: "draw", auction: auctionId })}
              onGiveLast={() => setPending({ kind: "last" })} />
          ) : (
            <EmptySpotlight state={state} sym={sym} />
          )}
          {running && !draw && (
            <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
              <Button variant="ghost" size="sm" disabled={busy || !live || lot?.current_bid != null} onClick={() => send({ cmd: "previous", auction: auctionId })}><ChevronLeft className="size-4" aria-hidden /> Previous player</Button>
              <Button variant={cur ? "subtle" : "gold"} size={cur ? "sm" : "lg"} disabled={busy || !live || lot?.current_bid != null || !state.counts.queued} onClick={() => send({ cmd: "next", auction: auctionId })}>
                {state.counts.queued ? "Next player" : "Queue finished"} <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          )}
        </Panel>

        {/* Team bidding */}
        <Panel>
          <PanelHeader title="Bids" description={state.settings.allow_jump_bids ? "Type or set the amount, then press the bidding team." : "Each bid is the next increment."} />
          <div className="border-b border-line px-5 py-3">
            <p className="text-xs text-steel" id="bid-amount-label">Bid amount</p>
            <div className="mt-1 flex items-center gap-2">
              <Button size="sm" variant="ghost" aria-label="Lower bid amount" disabled={!cur || !state.settings.allow_jump_bids || bidAmount <= (minNext ?? 0)} onClick={() => step(Math.max(minNext ?? 0, bidAmount - (cur?.increment ?? 0)))}><Minus className="size-4" /></Button>
              <input aria-labelledby="bid-amount-label" inputMode="numeric" autoComplete="off"
                readOnly={!cur || !state.settings.allow_jump_bids}
                value={cur ? (draft ?? String(bidAmount)) : ""} placeholder="—"
                onChange={(e) => { const digits = e.target.value.replace(/\D/g, "").slice(0, 12); setDraft(digits); setAmount(digits ? Number(digits) : minNext); }}
                onBlur={() => setDraft(null)}
                className={cn("h-12 min-w-0 flex-1 rounded-lg border bg-night/60 text-center font-display text-3xl tabular outline-none focus-visible:border-gold read-only:border-transparent read-only:bg-transparent",
                  tooLow ? "border-danger" : "border-line")} />
              <Button size="sm" variant="ghost" aria-label="Raise bid amount" disabled={!cur || !state.settings.allow_jump_bids} onClick={() => step(bidAmount + (cur?.increment ?? 0))}><Plus className="size-4" /></Button>
            </div>
            {cur && state.settings.allow_jump_bids && <p className="mt-1 text-xs text-steel">Type any amount to jump, such as straight from ₹500 to ₹1,000.</p>}
            {cur && tooLow && <p role="alert" className="mt-1 text-xs text-danger">The next bid must be at least {formatMoney(minNext!, sym)}.</p>}
            {cur && bidAmount !== minNext && <button className="mt-1 text-xs text-gold underline-offset-2 hover:underline" onClick={() => step(minNext!)}>Back to minimum {formatMoney(minNext!, sym)}</button>}
          </div>
          <ul className="divide-y divide-line/60">
            {state.teams.map((t) => {
              const blocked = teamBlock(t);
              const leading = lot?.current_team_id === t.id;
              return (
                <li key={t.id} className={cn("flex items-center gap-3 px-4 py-2.5", leading && "bg-gold/[0.07]")}>
                  <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-12 text-xs" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{t.name}</p>
                    <p className="text-xs text-steel tabular">{formatMoney(t.purse_remaining, sym)} left, {t.players_bought}/{t.squad_limit} players</p>
                    {blocked && cur && <p className={cn("text-xs", leading ? "text-gold" : "text-steel/80")}>{blocked}</p>}
                  </div>
                  <Button size="sm" variant={leading ? "subtle" : "gold"} disabled={busy || Boolean(blocked)} onClick={() => bid(t)} aria-label={`${t.name} bids ${formatMoney(bidAmount, sym)}`}>Bid</Button>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel>
          <PanelHeader title="Bid history" description={cur ? cur.player.full_name : "No player on the block"} />
          <ol className="max-h-80 divide-y divide-line/60 overflow-auto text-sm">
            {(cur?.bids ?? []).map((b) => (
              <li key={b.id} className={cn("flex items-center gap-3 px-5 py-2", b.is_cancelled && "opacity-50")}>
                <span className="size-2.5 rounded-full" style={{ background: b.primary_color }} aria-hidden />
                <span className="flex-1">{b.team_name}</span>
                <span className={cn("tabular", b.is_cancelled && "line-through")}>{formatMoney(b.amount, sym)}</span>
                <time className="w-16 text-right text-xs text-steel">{formatTime(b.created_at)}</time>
              </li>
            ))}
            {!cur?.bids.length && <li className="px-5 py-4 text-steel">No bids yet.</li>}
          </ol>
        </Panel>
        {draw ? (
          <BoardPanel board={board} sym={sym} disabled={busy || !running}
            onAssign={(l) => setPending({ kind: "assign", lot: l })} />
        ) : (
        <Panel>
          <PanelHeader title="Up next" description={`${state.counts.queued} queued`} />
          <ol className="max-h-80 divide-y divide-line/60 overflow-auto text-sm">
            {state.upcoming.map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-5 py-2">
                <span className="w-8 text-xs text-steel tabular">{u.sequence}</span>
                <span className="min-w-0 flex-1 truncate">{u.full_name}<span className="ml-2 text-xs text-steel">{u.category ?? label(u.playing_role)}</span></span>
                <Button size="sm" variant="ghost" disabled={busy || !live || lot?.current_bid != null} onClick={() => setPending({ kind: "open", lot: u.id, name: u.full_name })}>Open</Button>
              </li>
            ))}
            {!state.upcoming.length && <li className="px-5 py-4 text-steel">The queue is empty.</li>}
          </ol>
          <UnsoldList auctionId={auctionId} count={state.counts.unsold} disabled={busy || !live || lot?.current_bid != null}
            onOpen={(l) => setPending({ kind: "open", lot: l.id, name: l.name })} onRequeue={(l) => setPending({ kind: "reauction", lot: l.id, name: l.name })} />
        </Panel>
        )}
        <Panel>
          <PanelHeader title="Activity" />
          <ol className="max-h-80 divide-y divide-line/60 overflow-auto text-sm">
            {state.events.map((e) => (
              <li key={e.id} className="flex gap-3 px-5 py-2">
                <time className="w-16 shrink-0 text-xs text-steel">{formatTime(e.created_at)}</time>
                <span className={cn((e.event_type === "sold" || e.event_type === "assigned") && "font-semibold text-success", e.event_type === "unsold" && "text-danger", (e.event_type === "chit_drawn" || e.event_type === "category_opened") && "text-gold")}>{e.message}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      {/* Confirmations */}
      {pending?.kind === "sell" && lot && leader && (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} confirmLabel={`Sell for ${formatMoney(lot.current_bid, sym)}`}
          title={`Sell ${cur!.player.full_name} to ${leader.name}?`}
          description={`${formatMoney(lot.current_bid, sym)} comes out of ${leader.name}'s purse, leaving ${formatMoney(leader.purse_remaining - (lot.current_bid ?? 0), sym)}. The sale can only be reversed by a Super Admin.`}
          onConfirm={() => send({ cmd: "sell", lot: lot.id, amount: lot.current_bid!, team: leader.id }, `SOLD to ${leader.name}.`, () => setPending(null))} />
      )}
      {pending?.kind === "unsold" && lot && (draw ? (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} tone="danger" confirmLabel="Mark unsold" title={`Mark ${cur!.player.full_name} unsold?`}
          description="Nobody bid. They come back for another round after the rest of this category has been drawn."
          onConfirm={() => send({ cmd: "unsold", lot: lot.id }, "Marked unsold.", () => setPending(null))} />
      ) : (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} tone="danger" confirmLabel="Mark unsold" title={`Mark ${cur!.player.full_name} unsold?`}
          description="They can be brought back later from the unsold list."
          onConfirm={() => send({ cmd: "unsold", lot: lot.id }, "Marked unsold.", () => setPending(null))} />
      ))}
      {pending?.kind === "last" && board?.last_player && (
        <AssignDialog key="last" sym={sym} busy={busy} onClose={() => setPending(null)}
          title={`Give ${board.last_player.player_name} to ${board.last_player.team_name}?`}
          description={board.last_player.from_average
            ? `One player and one team are left. The price is the average paid for the other ${board.category.name} players. It comes out of the team's purse (${formatMoney(board.last_player.purse_remaining, sym)} left).`
            : `One player and one team are left. Nobody was bought at auction in this category, so the price starts at the base price.`}
          teams={[{ id: board.last_player.team_id, name: board.last_player.team_name, purse_remaining: board.last_player.purse_remaining }]}
          price={board.last_player.price} confirmLabel="Give player"
          onConfirm={(team, price, reason) => send({ cmd: "assign", lot: board.last_player!.lot_id, team, price, reason }, `${board.last_player!.player_name} joins ${board.last_player!.team_name}.`, () => setPending(null))} />
      )}
      {pending?.kind === "assign" && board && (
        <AssignDialog key={pending.lot.id} sym={sym} busy={busy} onClose={() => setPending(null)} requireReason
          title={`Assign ${pending.lot.player.full_name} without bidding?`}
          description="Use this only when the room agrees a team takes this player without an auction, for example an unsold player nobody will bid on."
          teams={board.open_teams} price={board.average ?? pending.lot.base_price} confirmLabel="Assign player"
          onConfirm={(team, price, reason) => send({ cmd: "assign", lot: pending.lot.id, team, price, reason }, "Player assigned.", () => setPending(null))} />
      )}
      {pending?.kind === "undo" && lot && (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} tone="danger" requireReason reasonLabel="Reason (kept in the audit log)" confirmLabel="Undo bid"
          title={`Undo ${leader?.name ?? "the"} bid of ${formatMoney(lot.current_bid, sym)}?`} description="The previous bid becomes the highest again."
          onConfirm={(reason) => send({ cmd: "cancel_bid", lot: lot.id, reason }, "Last bid cancelled.", () => setPending(null))} />
      )}
      {pending?.kind === "withdraw" && lot && (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} tone="danger" requireReason reasonLabel="Reason (kept in the audit log)" confirmLabel="Withdraw player"
          title={`Withdraw ${cur!.player.full_name} from the auction?`} description="Use this when a player becomes unavailable. They can be re-auctioned later."
          onConfirm={(reason) => send({ cmd: "withdraw", lot: lot.id, reason }, "Player withdrawn.", () => setPending(null))} />
      )}
      {pending?.kind === "end" && (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} tone="danger" confirmLabel="End auction" title="End the auction?"
          description={`${state.counts.queued} players are still queued and ${state.counts.unsold} are unsold. You can reopen the auction later if needed.`}
          onConfirm={() => send({ cmd: "end", auction: auctionId }, "The auction has ended.", () => setPending(null))} />
      )}
      {pending?.kind === "open" && (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} confirmLabel="Bring to the block" title={`Bring ${pending.name} to the block?`}
          description={cur ? `${cur.player.full_name} goes back to the queue.` : undefined}
          onConfirm={() => send({ cmd: "open", lot: pending.lot }, undefined, () => setPending(null))} />
      )}
      {pending?.kind === "reauction" && (
        <ConfirmDialog open onClose={() => setPending(null)} busy={busy} confirmLabel="Add to the end of the queue" title={`Re-auction ${pending.name}?`}
          description="They join the end of the queue for another round at the same base price."
          onConfirm={() => send({ cmd: "reauction", lot: pending.lot, base_price: null }, "Added back to the queue.", () => setPending(null))} />
      )}
    </div>
  );
}

function PlayerPhoto({ path, name }: { path: string | null; name: string }) {
  const url = usePlayerPhoto(path);
  return (
    <div className="aspect-[4/5] w-full max-w-44 overflow-hidden rounded-xl border border-line bg-gradient-to-b from-navy to-ink">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={name} className="size-full object-cover" /> : <span className="flex size-full items-center justify-center font-display text-5xl text-steel" aria-hidden>{initials(name)}</span>}
    </div>
  );
}

function Clock({ seconds, paused, total }: { seconds: number | null; paused: boolean; total: number }) {
  if (seconds === null) return <div className="flex w-32 flex-col items-center justify-center rounded-xl border border-line bg-ink/50 p-4 text-center text-sm text-steel">Clock off</div>;
  const pct = total > 0 ? Math.min(1, seconds / total) : 0;
  const urgent = seconds <= 5;
  return (
    <div className="flex w-32 flex-col items-center justify-center rounded-xl border border-line bg-ink/50 p-3" role="timer" aria-label={`${seconds} seconds left`}>
      <svg viewBox="0 0 100 100" className="size-24 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="6" className="text-white/10" />
        <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" pathLength={1} strokeDasharray={`${pct} 1`}
          className={cn("transition-[stroke-dasharray] duration-300", urgent ? "text-danger" : "text-gold")} />
      </svg>
      <span className={cn("-mt-[4.6rem] mb-8 font-display text-3xl tabular", urgent && "text-danger")}>{seconds}</span>
      <span className="text-xs text-steel">{paused ? "Paused" : seconds === 0 ? "Time" : "seconds"}</span>
    </div>
  );
}

function EmptySpotlight({ state, sym }: { state: RoomState; sym: string }) {
  const last = state.last_closed;
  const s = state.auction.status;
  return (
    <div className="flex min-h-72 flex-col items-center justify-center gap-3 p-8 text-center">
      {last && (
        <p className={cn("text-lg", last.status === "sold" ? "text-success" : "text-danger")}>
          {lastResult(last, sym)}
        </p>
      )}
      <p className="font-display text-3xl">
        {s === "scheduled" ? "Start the auction when the room is ready" : s === "completed" ? "The auction has ended" : s === "paused" ? "Auction paused" : state.counts.queued ? "Bring the next player to the block" : "Every queued player has been auctioned"}
      </p>
      <p className="max-w-md text-sm text-steel">
        {s === "scheduled" ? `${state.counts.total} players are in the pool.` : s === "live" && state.counts.queued ? "Press Next player, or open someone from the queue." : s === "live" && state.counts.unsold ? "Bring back unsold players from the list below, or end the auction." : ""}
      </p>
    </div>
  );
}

function UnsoldList({ auctionId, count, disabled, onOpen, onRequeue }: { auctionId: string; count: number; disabled: boolean; onOpen: (l: { id: string; name: string }) => void; onRequeue: (l: { id: string; name: string }) => void }) {
  const [rows, setRows] = useState<{ id: string; name: string; base_price: number }[]>([]);
  useEffect(() => {
    let live = true;
    getBrowserClient().from("auction_lots").select("id, base_price, players(full_name)").eq("auction_id", auctionId).eq("status", "unsold").order("sequence")
      .then(({ data }: { data: { id: string; base_price: number; players: unknown }[] | null }) => live && setRows((data ?? []).map((r) => ({ id: r.id, base_price: r.base_price, name: (r.players as { full_name: string }).full_name }))));
    return () => { live = false; };
  }, [auctionId, count]);
  if (!count) return null;
  return (
    <div className="border-t border-line">
      <p className="px-5 pt-3 text-sm font-semibold">Unsold ({count})</p>
      <ul className="max-h-48 divide-y divide-line/60 overflow-auto text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2 px-5 py-2">
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onOpen(r)}><RotateCcw className="size-3.5" aria-hidden /> Open now</Button>
            <Button size="sm" variant="ghost" onClick={() => onRequeue(r)}>Queue again</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function lastResult(last: NonNullable<RoomState["last_closed"]>, sym: string): string {
  if (last.status !== "sold") return `${last.player.full_name} went unsold`;
  if (last.assigned) return `${last.player.full_name} given to ${last.team?.name} for ${formatMoney(last.sold_price, sym)}`;
  return `${last.player.full_name} sold to ${last.team?.name} for ${formatMoney(last.sold_price, sym)}`;
}

/** The categories of a category-draw auction: put one on the board. */
function CategoryBar({ state, oneEachIds, disabled, sym, onPick }: { state: RoomState; oneEachIds: string[]; disabled: boolean; sym: string; onPick: (id: string | null) => void }) {
  const current = state.auction.current_category_id;
  if (!state.categories.length) {
    return <p className="rounded-lg border border-line bg-night/40 px-4 py-3 text-sm text-steel">No players in this auction have a category. Give each player a category in the pool so they can be drawn category by category.</p>;
  }
  const teamCount = state.teams.length;
  const uneven = state.categories.filter((c) => oneEachIds.includes(c.id) && c.total !== teamCount);
  return (
    <div className="space-y-2">
    <nav aria-label="Categories" className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm text-steel">Category on the board</span>
      {state.categories.map((c) => {
        const active = c.id === current;
        const done = c.left === 0;
        return (
          <button key={c.id} type="button" disabled={disabled || active} aria-pressed={active} onClick={() => onPick(c.id)}
            className={cn("inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition disabled:cursor-not-allowed",
              active ? "border-transparent font-semibold text-ink" : "border-line bg-night/40 text-mist hover:border-gold/60 disabled:opacity-60",
              done && !active && "opacity-50")}
            style={active ? { background: c.color } : undefined}>
            {!active && <span className="size-2.5 rounded-full" style={{ background: c.color }} aria-hidden />}
            {c.name}
            <span className={cn("tabular text-xs", active ? "text-ink/70" : "text-steel")}>{formatMoney(c.base_price, sym)}, {c.sold}/{c.total} sold</span>
          </button>
        );
      })}
    </nav>
    {uneven.length > 0 && (
      <p role="status" className="rounded-lg border border-ember/40 bg-ember/10 px-4 py-2 text-sm text-mist">
        Each category gives one player to each of the {teamCount} teams, so it needs exactly {teamCount} players.{" "}
        {uneven.map((c) => `${c.name} has ${c.total}`).join("; ")}.{" "}
        {uneven.some((c) => c.total > teamCount) ? "Extra players stay unsold. " : ""}
        {uneven.some((c) => c.total < teamCount) ? "Some teams will get no player from a short category." : ""}
      </p>
    )}
    </div>
  );
}

/** Spotlight of a category-draw auction between players: the chit bowl. */
function DrawSpotlight({ state, sym, busy, onDraw, onGiveLast }: { state: RoomState; sym: string; busy: boolean; onDraw: () => void; onGiveLast: () => void }) {
  const s = state.auction.status;
  const board = state.board;
  const last = state.last_closed;
  if (s !== "live" && s !== "paused") return <EmptySpotlight state={state} sym={sym} />;
  const bowl = board?.lots.filter((l) => l.status === "queued").length ?? 0;
  const garage = board?.lots.filter((l) => l.status === "unsold").length ?? 0;
  const openTeams = board?.open_teams.length ?? 0;
  return (
    <div className="flex min-h-72 flex-col items-center justify-center gap-4 p-8 text-center">
      {last && <p className={cn("text-lg", last.status === "sold" ? "text-success" : "text-danger")}>{lastResult(last, sym)}</p>}
      {!board ? (
        <>
          <p className="font-display text-3xl">Put a category on the board</p>
          <p className="max-w-md text-sm text-steel">Pick a category above. Its players appear on the big screen, then you draw chits one by one.</p>
        </>
      ) : board.last_player ? (
        <>
          <p className="font-display text-3xl">One player, one team</p>
          <p className="max-w-lg text-mist">
            {board.last_player.player_name} goes to {board.last_player.team_name} for {formatMoney(board.last_player.price, sym)}
            {board.last_player.from_average ? `, the average paid for the other ${board.category.name} players.` : ", the base price (no one in this category was bought at auction)."}
          </p>
          <Button size="lg" disabled={busy || s !== "live"} onClick={onGiveLast}><UserCheck className="size-5" aria-hidden /> Give to {board.last_player.team_name} for {formatMoney(board.last_player.price, sym)}</Button>
        </>
      ) : bowl + garage === 0 || openTeams === 0 ? (
        <>
          <p className="font-display text-3xl">{board.category.name} is complete</p>
          <p className="max-w-md text-sm text-steel">{openTeams === 0 ? "Every team has its player from this category." : "No players are left in this category."} Pick the next category above.</p>
        </>
      ) : (
        <>
          <p className="font-display text-3xl">{bowl ? `${bowl} chit${bowl === 1 ? "" : "s"} in the bowl` : `Unsold round: ${garage} player${garage === 1 ? "" : "s"}`}</p>
          <p className="max-w-md text-sm text-steel">
            {bowl ? `Draw a chit to bring a ${board.category.name} player to the block.${garage ? ` ${garage} unsold come back after the bowl is empty.` : ""}` : "Everyone unsold comes back. Draw a chit to auction them again."}
          </p>
          <Button size="lg" variant="gold" disabled={busy || s !== "live"} onClick={onDraw}><Shuffle className="size-5" aria-hidden /> {bowl ? "Draw a chit" : "Draw from the unsold"}</Button>
          {s === "paused" && <p className="text-sm text-gold">Resume the auction to draw.</p>}
        </>
      )}
    </div>
  );
}

const BOARD_STATUS: Record<BoardLot["status"], { text: string; tone: "info" | "ember" | "success" | "danger" }> = {
  queued: { text: "In the bowl", tone: "info" },
  live: { text: "On the block", tone: "ember" },
  sold: { text: "Sold", tone: "success" },
  unsold: { text: "Unsold", tone: "danger" },
};

function BoardPanel({ board, sym, disabled, onAssign }: { board: RoomBoard | null; sym: string; disabled: boolean; onAssign: (l: BoardLot) => void }) {
  if (!board) {
    return (
      <Panel>
        <PanelHeader title="Category board" />
        <p className="px-5 py-4 text-sm text-steel">No category on the board yet.</p>
      </Panel>
    );
  }
  return (
    <Panel>
      <PanelHeader title={board.category.name}
        description={`Base ${formatMoney(board.category.base_price, sym)}. ${board.cap === 1 ? "One player per team." : board.cap ? `Up to ${board.cap} per team.` : ""}${board.average !== null ? ` Average so far ${formatMoney(board.average, sym)}.` : ""}`} />
      <ul className="max-h-80 divide-y divide-line/60 overflow-auto text-sm">
        {board.lots.map((l) => {
          const st = BOARD_STATUS[l.status];
          return (
            <li key={l.id} className="flex items-center gap-3 px-5 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{l.player.full_name}</span>
                {l.status === "sold" && l.team && (
                  <span className="flex items-center gap-1.5 text-xs text-steel">
                    <span className="size-2 rounded-full" style={{ background: l.team.primary_color }} aria-hidden />
                    {l.team.name}, {formatMoney(l.sold_price, sym)}{l.assigned && " (given at average)"}
                  </span>
                )}
                {l.status === "unsold" && <span className="block text-xs text-steel">Round {l.round} went unsold</span>}
              </span>
              <Badge tone={st.tone}>{st.text}</Badge>
              {(l.status === "unsold" || l.status === "queued") && board.open_teams.length > 0 && !board.last_player && (
                <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onAssign(l)} aria-label={`Assign ${l.player.full_name} without bidding`}>Assign</Button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="border-t border-line px-5 py-3 text-sm">
        {board.open_teams.length ? (
          <p className="text-steel">Still need a {board.category.name} player: <span className="text-mist">{board.open_teams.map((t) => t.name).join(", ")}</span></p>
        ) : (
          <p className="text-success">Every team has its {board.category.name} player.</p>
        )}
      </div>
    </Panel>
  );
}

function AssignDialog({ title, description, teams, price: initialPrice, sym, busy, requireReason, confirmLabel, onClose, onConfirm }: {
  title: string; description: string; teams: { id: string; name: string; purse_remaining: number }[]; price: number; sym: string; busy: boolean;
  requireReason?: boolean; confirmLabel: string; onClose: () => void; onConfirm: (team: string, price: number, reason: string) => void;
}) {
  const [team, setTeam] = useState(teams[0]?.id ?? "");
  const [price, setPrice] = useState(String(initialPrice));
  const amount = Number(price);
  const chosen = teams.find((t) => t.id === team);
  const problem = !chosen ? "Choose a team." : !Number.isInteger(amount) || amount < 0 ? "Enter the price in whole rupees." : amount > chosen.purse_remaining ? `${chosen.name} has only ${formatMoney(chosen.purse_remaining, sym)} left.` : null;
  return (
    <ConfirmDialog open onClose={onClose} busy={busy} title={title} description={description} requireReason={requireReason} reasonLabel="Reason (kept in the audit log)"
      confirmLabel={problem ? confirmLabel : `${confirmLabel} for ${formatMoney(amount, sym)}`}
      onConfirm={(reason) => { if (!problem) onConfirm(team, amount, reason); else toast.error(problem); }}>
      <div className="space-y-4">
        {teams.length > 1 && (
          <Field label="Team" htmlFor="assign-team">
            <Select id="assign-team" value={team} onChange={(e) => setTeam(e.target.value)}>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({formatMoney(t.purse_remaining, sym)} left)</option>)}
            </Select>
          </Field>
        )}
        <Field label="Price" htmlFor="assign-price" error={problem && chosen ? problem : undefined} hint="Comes out of the team's purse.">
          <Input id="assign-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(problem && chosen)} />
        </Field>
      </div>
    </ConfirmDialog>
  );
}
