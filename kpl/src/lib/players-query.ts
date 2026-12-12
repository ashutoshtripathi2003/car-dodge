import "server-only";
import { z } from "zod";
import { PAYMENT_STATUSES, PLAYING_ROLES, REGISTRATION_STATUSES, TSHIRT_SIZES } from "@/lib/labels";
import type { createClient } from "@/lib/supabase/server";

export const AUCTION_STATUS_FILTERS = ["eligible", "not_in_pool", "queued", "live", "sold", "unsold", "withdrawn"] as const;

export const playerFilterSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(REGISTRATION_STATUSES).optional().catch(undefined),
  role: z.enum(PLAYING_ROLES).optional().catch(undefined),
  payment: z.enum(PAYMENT_STATUSES).optional().catch(undefined),
  size: z.enum(TSHIRT_SIZES).optional().catch(undefined),
  auction: z.enum(AUCTION_STATUS_FILTERS).optional().catch(undefined),
  eligible: z.enum(["1", "0"]).optional().catch(undefined),
  archived: z.enum(["1", "all"]).optional().catch(undefined),
  source: z.enum(["web", "admin", "import"]).optional().catch(undefined),
  sort: z.enum(["newest", "oldest", "name", "id", "flat"]).default("newest").catch("newest"),
  page: z.coerce.number().int().min(1).max(10000).default(1).catch(1),
});
export type PlayerFilters = z.infer<typeof playerFilterSchema>;

export function parsePlayerFilters(sp: Record<string, string | string[] | undefined>): PlayerFilters {
  const flat = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined]));
  return playerFilterSchema.parse(flat);
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Build a filtered query on admin_players. RLS on players still applies. */
export function playersQuery(supabase: Supa, f: PlayerFilters, columns = "*", count = false) {
  let q = supabase.from("admin_players").select(columns, count ? { count: "exact" } : undefined);
  if (f.archived === "1") q = q.eq("is_archived", true);
  else if (f.archived !== "all") q = q.eq("is_archived", false);
  if (f.status) q = q.eq("status", f.status);
  if (f.role) q = q.eq("playing_role", f.role);
  if (f.payment) q = q.eq("payment_status", f.payment);
  if (f.size) q = q.eq("tshirt_size", f.size);
  if (f.source) q = q.eq("source", f.source);
  if (f.eligible === "1") q = q.eq("auction_eligible", true);
  if (f.eligible === "0") q = q.eq("auction_eligible", false);
  if (f.auction) q = q.eq("auction_status", f.auction);
  if (f.q) {
    // Strip PostgREST filter syntax characters before building the OR filter.
    const term = f.q.replace(/[%,()*\\:."]/g, " ").trim();
    const digits = term.replace(/\D/g, "");
    if (term) {
      const ors = [`full_name.ilike.%${term}%`, `registration_id.ilike.%${term}%`, `flat_number.ilike.%${term}%`, `jersey_name.ilike.%${term}%`];
      if (digits.length >= 4) ors.push(`payment_utr.ilike.%${digits}%`, `mobile.ilike.%${digits}%`);
      q = q.or(ors.join(","));
    }
  }
  const order: Record<PlayerFilters["sort"], [string, boolean]> = {
    newest: ["created_at", false],
    oldest: ["created_at", true],
    name: ["full_name", true],
    id: ["registration_id", true],
    flat: ["flat_number", true],
  };
  const [col, asc] = order[f.sort];
  return q.order(col, { ascending: asc }).order("id", { ascending: true });
}

export const PAGE_SIZE = 25;

export function filtersToSearch(f: Partial<PlayerFilters>, patch: Partial<Record<keyof PlayerFilters, string | number | undefined>> = {}) {
  const merged: Record<string, unknown> = { ...f, ...patch };
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === "" || (k === "page" && Number(v) === 1) || (k === "sort" && v === "newest")) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
