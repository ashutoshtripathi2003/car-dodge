"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/errors";
import type { RoomState } from "@/app/admin/(console)/auction/actions";
import { signPlayerPhotos } from "@/app/admin/(console)/upload-actions";

const POLL_MS = 2000;

/**
 * Live auction state, read from the server-authoritative `get_auction_state`
 * RPC with the administrator's own session. Supabase Realtime pushes a
 * refresh the moment anything happens; polling every two seconds is the
 * fallback when the realtime connection is unavailable.
 */
export function useAuctionRoom(auctionId: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState(0);
  const [realtime, setRealtime] = useState(false);
  const offset = useRef(0);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    const started = Date.now();
    const { data, error: e } = await getBrowserClient().rpc("get_auction_state", { p_auction: auctionId });
    if (mine !== seq.current) return; // a newer request already answered
    if (e) { setError(friendlyError(e)); return; }
    const s = data as RoomState;
    // Estimate the server clock so countdowns agree across screens.
    const rtt = Date.now() - started;
    offset.current = new Date(s.server_time).getTime() - (started + rtt / 2);
    setState(s);
    setError(null);
    setLastSync(Date.now());
  }, [auctionId]);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    const supabase = getBrowserClient();
    const channel = supabase
      .channel(`auction-${auctionId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "auction_events", filter: `auction_id=eq.${auctionId}` }, () => refresh())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "auctions", filter: `id=eq.${auctionId}` }, () => refresh())
      .subscribe((status: string) => setRealtime(status === "SUBSCRIBED"));
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [auctionId, refresh]);

  const serverNow = useCallback(() => Date.now() + offset.current, []);
  const now = useTicker();
  const stale = lastSync > 0 && now - lastSync > 8000;
  return { state, error, refresh, serverNow, stale, realtime };
}

// A shared ticking clock (one interval for the whole page).
let tick = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
function subscribe(cb: () => void) {
  listeners.add(cb);
  timer ??= setInterval(() => { tick = Date.now(); listeners.forEach((l) => l()); }, 250);
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) { clearInterval(timer); timer = undefined; }
  };
}
/** Re-renders four times a second; returns a tick counter (0 on the server). */
export function useTicker() {
  return useSyncExternalStore(subscribe, () => tick, () => 0);
}

/** Seconds left on the bidding clock, or null when there is no clock. */
export function useCountdown(state: RoomState | null, serverNow: () => number) {
  useTicker();
  if (!state) return null;
  const a = state.auction;
  if (a.status === "paused") return a.paused_remaining_ms === null ? null : Math.ceil(a.paused_remaining_ms / 1000);
  if (!a.timer_ends_at) return null;
  return Math.max(0, Math.ceil((new Date(a.timer_ends_at).getTime() - serverNow()) / 1000));
}

const photoCache = new Map<string, Promise<string | null>>();
/**
 * Short-lived signed URL for a private player photo. Photos in Supabase
 * Storage are signed with the administrator's session (RLS checks
 * view_players); photos in R2 by the server, after the same check.
 */
export function usePlayerPhoto(path: string | null | undefined) {
  const [url, setUrl] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    if (!photoCache.has(path)) {
      photoCache.set(path, path.startsWith("r2:")
        ? signPlayerPhotos([path]).then((r) => (r.ok ? (r.data?.[path] ?? null) : null)).catch(() => null)
        : getBrowserClient().storage.from("player-photos").createSignedUrl(path, 3600)
          .then((r: { data: { signedUrl: string } | null }) => r.data?.signedUrl ?? null).catch(() => null));
    }
    photoCache.get(path)!.then((u) => live && setUrl({ path, url: u }));
    return () => { live = false; };
  }, [path]);
  return path && url?.path === path ? url.url : null;
}
