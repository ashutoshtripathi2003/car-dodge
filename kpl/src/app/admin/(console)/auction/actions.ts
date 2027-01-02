"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { istLocalToIso } from "@/lib/format";
import { can } from "@/lib/auth";
import { nameKey } from "@/lib/import-normalize";
import { PLAYING_ROLES } from "@/lib/labels";

const id = z.uuid();
const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const optMoney = z.preprocess((v) => (v === "" || v == null ? null : v), money.nullable());
const REVALIDATE = ["/admin/auction", "/auction"];

// ---------------------------------------------------------------- auctions
const auctionSchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(120),
  format: z.enum(["queue", "category_draw"]),
  scheduled_at: z.preprocess((v) => (v ? istLocalToIso(String(v)) : null), z.string().nullable()),
});

export async function saveAuction(auctionId: string | null, input: unknown) {
  return adminAction<{ id: string }>("manage_pool", async ({ supabase }) => {
    const d = auctionSchema.parse(input);
    if (auctionId) {
      must(await supabase.from("auctions").update(d).eq("id", id.parse(auctionId)).select("id").single());
      return { ok: true as const, data: { id: auctionId }, message: "Auction updated." };
    }
    const row = must(await supabase.from("auctions").insert(d).select("id").single());
    return { ok: true as const, data: { id: row!.id }, message: "Auction created." };
  }, { revalidate: REVALIDATE });
}

export async function deleteAuction(auctionId: string) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const aid = id.parse(auctionId);
    const { count } = await supabase.from("auction_lots").select("id", { count: "exact", head: true }).eq("auction_id", aid);
    if (count) return { ok: false as const, error: "Remove every player from the pool before deleting this auction." };
    const res = must(await supabase.from("auctions").delete().eq("id", aid).select("id"));
    if (!res?.length) return { ok: false as const, error: "Only auctions that have not started can be deleted." };
    return { ok: true as const, message: "Auction deleted." };
  }, { revalidate: REVALIDATE });
}

/**
 * Delete an auction and undo everything it did (pool, bids, squads, purses).
 * Super Admin only, and not while it is live; the database checks both again.
 */
export async function deleteAuctionCompletely(auctionId: string, confirmName: string) {
  return adminAction("manage_settings", async ({ supabase }) => {
    const r = must(await supabase.rpc("auction_delete", {
      p_auction: id.parse(auctionId), p_confirm_name: z.string().max(200).parse(confirmName),
    })) as { name: string; players_in_pool: number; bids: number; players_released: number };
    const freed = r.players_released ? ` ${r.players_released} bought player${r.players_released === 1 ? " is" : "s are"} free again and team money is back.` : "";
    return { ok: true as const, message: `"${r.name}" deleted.${freed}` };
  }, { revalidate: [...REVALIDATE, "/admin/teams", "/"] });
}

// -------------------------------------------------------------- categories
const categorySchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(40),
  description: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(300).nullable()),
  base_price: money,
  max_per_team: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(0).max(50).nullable()),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #C4952C"),
  sort_order: z.coerce.number().int().min(0).max(999),
});

export async function saveCategory(categoryId: string | null, input: unknown) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const d = categorySchema.parse(input);
    if (categoryId) must(await supabase.from("player_categories").update(d).eq("id", id.parse(categoryId)).select("id").single());
    else must(await supabase.from("player_categories").insert(d).select("id").single());
    return { ok: true as const, message: categoryId ? "Category updated." : "Category added." };
  }, { revalidate: REVALIDATE });
}

export async function deleteCategory(categoryId: string) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const cid = id.parse(categoryId);
    const { count } = await supabase.from("auction_lots").select("id", { count: "exact", head: true }).eq("category_id", cid).neq("status", "queued");
    if (count) return { ok: false as const, error: "Players in this category have already been auctioned. Keep it for the records." };
    must(await supabase.from("player_categories").delete().eq("id", cid));
    return { ok: true as const, message: "Category deleted." };
  }, { revalidate: REVALIDATE });
}

// -------------------------------------------------------------------- pool
export async function searchPoolCandidates(auctionId: string, input: unknown) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const aid = id.parse(auctionId);
    const f = z.object({ q: z.string().trim().max(60).default(""), role: z.string().max(20).default("") }).parse(input);
    const { data: inPool } = await supabase.from("auction_lots").select("player_id").eq("auction_id", aid);
    const exclude = (inPool ?? []).map((r) => r.player_id);
    let q = supabase.from("admin_players").select("id, registration_id, full_name, playing_role, city, skill_level")
      .eq("status", "approved").eq("auction_eligible", true).eq("is_archived", false).is("team_id", null)
      .order("registration_id").limit(200);
    const term = f.q.replace(/[%,()*\\:."]/g, " ").trim();
    if (term) q = q.or(`full_name.ilike.%${term}%,registration_id.ilike.%${term}%,city.ilike.%${term}%`);
    if (f.role) q = q.eq("playing_role", f.role);
    if (exclude.length) q = q.not("id", "in", `(${exclude.join(",")})`);
    return must(await q) ?? [];
  });
}

const addSchema = z.object({
  playerIds: z.array(id).min(1, "Choose at least one player").max(1000),
  categoryId: z.preprocess((v) => (v === "" ? null : v), id.nullable()),
  basePrice: optMoney,
});

export async function addToPool(auctionId: string, input: unknown) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const d = addSchema.parse(input);
    const added = must(await supabase.rpc("auction_add_to_pool", {
      p_auction: id.parse(auctionId), p_player_ids: d.playerIds, p_category: d.categoryId, p_base_price: d.basePrice,
    })) as number;
    return { ok: true as const, message: `${added} player${added === 1 ? "" : "s"} added to the pool.` };
  }, { revalidate: REVALIDATE });
}

export async function removeFromPool(lotIds: string[]) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const ids = z.array(id).min(1).max(1000).parse(lotIds);
    for (const l of ids) must(await supabase.rpc("auction_remove_from_pool", { p_lot: l }));
    return { ok: true as const, message: `${ids.length} removed from the pool.` };
  }, { revalidate: REVALIDATE });
}

export async function reorderPool(auctionId: string, lotIds: string[]) {
  return adminAction("manage_pool", async ({ supabase }) => {
    must(await supabase.rpc("auction_reorder_pool", { p_auction: id.parse(auctionId), p_lot_ids: z.array(id).max(5000).parse(lotIds) }));
    return { ok: true as const, message: "Order saved." };
  }, { revalidate: REVALIDATE });
}

/** Group the queue by category display order, keeping the current order within each category. */
export async function orderPoolByCategory(auctionId: string) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const aid = id.parse(auctionId);
    const [{ data: lots }, { data: cats }] = await Promise.all([
      supabase.from("auction_lots").select("id, sequence, category_id").eq("auction_id", aid),
      supabase.from("player_categories").select("id, sort_order, name"),
    ]);
    const rank = new Map((cats ?? []).map((c, i) => [c.id, c.sort_order * 1000 + i]));
    const ids = [...(lots ?? [])]
      .sort((a, b) => (a.category_id ? rank.get(a.category_id) ?? 1e9 : 2e9) - (b.category_id ? rank.get(b.category_id) ?? 1e9 : 2e9) || a.sequence - b.sequence)
      .map((l) => l.id);
    must(await supabase.rpc("auction_reorder_pool", { p_auction: aid, p_lot_ids: ids }));
    return { ok: true as const, message: "Pool ordered by category." };
  }, { revalidate: REVALIDATE });
}

export async function shufflePool(auctionId: string, categoryId: string | null) {
  return adminAction("manage_pool", async ({ supabase }) => {
    must(await supabase.rpc("auction_shuffle_pool", { p_auction: id.parse(auctionId), p_category: categoryId ? id.parse(categoryId) : null }));
    return { ok: true as const, message: categoryId ? "Category shuffled." : "Queue shuffled." };
  }, { revalidate: REVALIDATE });
}

const lotEditSchema = z.object({
  lotIds: z.array(id).min(1).max(1000),
  categoryId: z.preprocess((v) => (v === "" ? null : v), id.nullable().optional()),
  basePrice: optMoney.optional(),
});

/** Change the category and/or base price of queued (or unsold) lots. */
export async function updateLots(input: unknown) {
  return adminAction("manage_pool", async ({ supabase }) => {
    const d = lotEditSchema.parse(input);
    const patch: Record<string, unknown> = {};
    if (d.categoryId !== undefined) patch.category_id = d.categoryId;
    if (d.basePrice !== undefined && d.basePrice !== null) patch.base_price = d.basePrice;
    if (!Object.keys(patch).length) return { ok: false as const, error: "Nothing to change." };
    must(await supabase.from("auction_lots").update(patch).in("id", d.lotIds).in("status", ["queued", "unsold"]));
    return { ok: true as const, message: "Pool updated." };
  }, { revalidate: REVALIDATE });
}

const importRow = z.object({
  registration_id: z.string().regex(/^[A-Z0-9]{2,10}-\d{3,6}$/).nullable(),
  full_name: z.string().trim().min(2).max(120).nullable(),
  playing_role: z.enum(PLAYING_ROLES).nullable(),
  category: z.string().trim().min(1).max(40).nullable(),
  base_price: z.number().int().min(0).max(1_000_000_000_000).nullable(),
}).refine((r) => r.registration_id || r.full_name, "Each row needs a registration ID or a name");
export type PoolImportRow = z.infer<typeof importRow>;

const importOptions = z.object({ createCategories: z.boolean(), registerMissing: z.boolean() });
export type PoolImportOptions = z.infer<typeof importOptions>;

const CATEGORY_COLOURS = ["#D4A537", "#FF6A13", "#4C8DFF", "#2FBF71", "#F0475C", "#A970FF", "#14B8A6", "#F472B6", "#EAB308", "#60A5FA", "#FB923C", "#94A3B8"];

/**
 * Add players to the pool from a spreadsheet. A row finds its player by
 * registration ID, or else by name. Categories can be created from the file,
 * and players who are not registered yet can be added (auction-ready),
 * auction-eligible players (that needs the player-review permission too).
 * The pool RPC re-checks eligibility for every player.
 */
export async function importPool(auctionId: string, rows: PoolImportRow[], options: PoolImportOptions = { createCategories: false, registerMissing: false }) {
  return adminAction<{ added: number; registered: number; categoriesCreated: string[]; problems: string[] }>("manage_pool", async ({ ctx, supabase }) => {
    const aid = id.parse(auctionId);
    const list = z.array(importRow).min(1).max(2000).parse(rows);
    const opt = importOptions.parse(options);
    if (opt.registerMissing && !can(ctx, "review_players")) {
      return { ok: false as const, error: "Registering new players needs the player review permission. Untick that option or ask a super admin." };
    }
    const problems: string[] = [];
    const label = (r: PoolImportRow) => r.registration_id ?? r.full_name ?? "Row";

    // Categories: find each by name, creating the missing ones if asked.
    const { data: cats } = await supabase.from("player_categories").select("id, name, sort_order");
    const catByName = new Map((cats ?? []).map((c) => [nameKey(c.name), c.id as string]));
    const categoriesCreated: string[] = [];
    if (opt.createCategories) {
      let order = Math.max(0, ...(cats ?? []).map((c) => c.sort_order as number));
      for (const r of list) {
        if (!r.category || catByName.has(nameKey(r.category))) continue;
        const base = list.find((x) => x.category && nameKey(x.category) === nameKey(r.category!) && x.base_price !== null)?.base_price ?? 0;
        order += 1;
        const made = must(await supabase.from("player_categories").insert({
          name: r.category, base_price: base, sort_order: order, max_per_team: null,
          color: CATEGORY_COLOURS[categoriesCreated.length % CATEGORY_COLOURS.length],
        }).select("id").single()) as { id: string };
        catByName.set(nameKey(r.category), made.id);
        categoriesCreated.push(r.category);
      }
    }

    // Players: by registration ID, else by a unique name.
    const fetchPlayers = async () => {
      const { data } = await supabase.from("admin_players")
        .select("id, registration_id, full_name, status, auction_eligible, is_archived, team_id").eq("is_archived", false);
      return data ?? [];
    };
    let players = await fetchPlayers();
    const find = (r: PoolImportRow) => {
      if (r.registration_id) return players.filter((p) => p.registration_id === r.registration_id);
      return players.filter((p) => nameKey(p.full_name) === nameKey(r.full_name));
    };

    let registered = 0;
    if (opt.registerMissing) {
      const fresh = list.filter((r) => !r.registration_id && find(r).length === 0);
      const unique = [...new Map(fresh.map((r) => [nameKey(r.full_name), r])).values()];
      if (unique.length) {
        const res = must(await supabase.rpc("import_players", {
          p_file_name: "Auction pool import",
          p_rows: unique.map((r) => ({ full_name: r.full_name, playing_role: r.playing_role })),
          p_status: "approved",
          p_mark_eligible: true,
          p_update_existing: false,
        })) as { created: number; errors: { row: number; error: string }[] };
        registered = res.created;
        for (const e of res.errors) problems.push(`${unique[e.row - 1]?.full_name ?? "Row " + e.row}: ${e.error}`);
        players = await fetchPlayers();
      }
    }

    const groups = new Map<string, { category: string | null; price: number | null; ids: string[] }>();
    const seen = new Set<string>();
    for (const r of list) {
      const hits = find(r);
      if (hits.length === 0) { problems.push(`${label(r)}: no registered player ${r.registration_id ? "with this registration ID" : "with this name"}`); continue; }
      if (hits.length > 1) { problems.push(`${label(r)}: ${hits.length} players have this name (${hits.map((h) => h.registration_id).join(", ")}). Use the registration ID instead.`); continue; }
      const p = hits[0];
      if (seen.has(p.id as string)) { problems.push(`${label(r)}: listed twice in the file`); continue; }
      seen.add(p.id as string);
      if (p.status !== "approved" || !p.auction_eligible) { problems.push(`${label(r)} (${p.registration_id}): archived. Restore them on the Players page first.`); continue; }
      if (p.team_id) { problems.push(`${label(r)}: already in a squad`); continue; }
      const cat = r.category ? catByName.get(nameKey(r.category)) : null;
      if (cat === undefined) { problems.push(`${label(r)}: category "${r.category}" does not exist`); continue; }
      const key = `${cat}|${r.base_price}`;
      const g = groups.get(key) ?? { category: cat, price: r.base_price, ids: [] as string[] };
      g.ids.push(p.id as string);
      groups.set(key, g);
    }
    let added = 0;
    for (const g of groups.values()) {
      added += (must(await supabase.rpc("auction_add_to_pool", { p_auction: aid, p_player_ids: g.ids, p_category: g.category, p_base_price: g.price })) as number);
    }
    return { ok: true as const, data: { added, registered, categoriesCreated, problems }, message: `${added} added to the pool.` };
  }, { revalidate: [...REVALIDATE, "/admin/players"] });
}

// ------------------------------------------------------------ control room
const command = z.discriminatedUnion("cmd", [
  z.object({ cmd: z.enum(["start", "pause", "resume", "end", "next", "previous", "reset_timer"]), auction: id }),
  z.object({ cmd: z.literal("open"), lot: id }),
  z.object({ cmd: z.literal("bid"), lot: id, team: id, amount: money, expected: money.nullable() }),
  z.object({ cmd: z.literal("cancel_bid"), lot: id, reason: z.string().trim().min(3, "Give a reason").max(300) }),
  z.object({ cmd: z.literal("sell"), lot: id, amount: money, team: id }),
  z.object({ cmd: z.literal("unsold"), lot: id }),
  z.object({ cmd: z.literal("withdraw"), lot: id, reason: z.string().trim().min(3, "Give a reason").max(300) }),
  z.object({ cmd: z.literal("reauction"), lot: id, base_price: optMoney }),
  z.object({ cmd: z.literal("set_category"), auction: id, category: id.nullable() }),
  z.object({ cmd: z.literal("draw"), auction: id }),
  z.object({ cmd: z.literal("squads"), auction: id, show: z.boolean() }),
  z.object({ cmd: z.literal("assign"), lot: id, team: id, price: money, reason: z.string().trim().max(300).optional() }),
]);
export type RoomCommand = z.input<typeof command>;

/**
 * Every auction-room action goes through the database engine, which locks
 * the auction, lot and team rows, validates the rules and writes the event
 * and audit records in the same transaction.
 */
export async function roomCommand(input: RoomCommand) {
  return adminAction<unknown>("run_auction", async ({ supabase }) => {
    const c = command.parse(input);
    const call = (fn: string, args: Record<string, unknown>) => supabase.rpc(fn as never, args as never);
    switch (c.cmd) {
      case "start": return must(await call("auction_start", { p_auction: c.auction }));
      case "pause": return must(await call("auction_pause", { p_auction: c.auction }));
      case "resume": return must(await call("auction_resume", { p_auction: c.auction }));
      case "end": return must(await call("auction_end", { p_auction: c.auction }));
      case "next": return must(await call("auction_next_lot", { p_auction: c.auction }));
      case "previous": return must(await call("auction_previous_lot", { p_auction: c.auction }));
      case "reset_timer": return must(await call("auction_reset_timer", { p_auction: c.auction }));
      case "open": return must(await call("auction_open_lot", { p_lot: c.lot }));
      case "bid": return must(await call("auction_place_bid", { p_lot: c.lot, p_team: c.team, p_amount: c.amount, p_expected_current: c.expected }));
      case "cancel_bid": return must(await call("auction_cancel_last_bid", { p_lot: c.lot, p_reason: c.reason }));
      case "sell": return must(await call("auction_confirm_sale", { p_lot: c.lot, p_expected_amount: c.amount, p_expected_team: c.team }));
      case "unsold": return must(await call("auction_mark_unsold", { p_lot: c.lot }));
      case "withdraw": return must(await call("auction_withdraw_lot", { p_lot: c.lot, p_reason: c.reason }));
      case "reauction": return must(await call("auction_reauction_lot", { p_lot: c.lot, p_base_price: c.base_price }));
      case "set_category": return must(await call("auction_set_category", { p_auction: c.auction, p_category: c.category }));
      case "draw": return must(await call("auction_draw_lot", { p_auction: c.auction }));
      case "squads": return must(await call("auction_show_squads", { p_auction: c.auction, p_show: c.show }));
      case "assign": return must(await call("auction_assign_lot", { p_lot: c.lot, p_team: c.team, p_price: c.price, p_reason: c.reason || null }));
    }
  }, { revalidate: ["/auction"] });
}

/** Read the room state (the RPC checks run_auction, manage_pool or view_auction_reports). */
export async function getRoomState(auctionId: string) {
  return adminAction<RoomState>(["run_auction", "manage_pool", "view_auction_reports"], async ({ supabase }) => {
    return must(await supabase.rpc("get_auction_state", { p_auction: id.parse(auctionId) })) as RoomState;
  });
}

export async function reverseSale(lotId: string, reason: string) {
  return adminAction("reverse_sales", async ({ supabase }) => {
    must(await supabase.rpc("auction_reverse_sale", { p_lot: id.parse(lotId), p_reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(300).parse(reason) }));
    return { ok: true as const, message: "Sale reversed. The player is back in the pool as unsold and the purse is refunded." };
  }, { revalidate: ["/admin/auction", "/auction", "/teams"] });
}

// ------------------------------------------------------------------ types
export interface RoomTeam {
  id: string; name: string; short_name: string; logo_path: string | null; primary_color: string; secondary_color: string;
  initial_purse: number; purse_spent: number; purse_remaining: number; max_bid: number; players_bought: number; squad_limit: number;
  /** The team already has its quota from the current player's category. */
  category_full: boolean;
}
export interface RoomBid { id: number; amount: number; team_id: string; created_at: string; is_cancelled: boolean; cancel_reason: string | null; team_name: string; short_name: string; primary_color: string }
export interface RoomPlayer {
  id: string; registration_id: string; full_name: string; age: number | null; city: string | null; playing_role: string | null;
  batting_style: string | null; bowling_style: string | null; experience_years: number | null; experience_summary: string | null;
  previous_tournaments: string | null; achievements: string | null; skill_level: string | null; photo_path: string | null; action_photo_path: string | null;
}
export interface RoomLot {
  id: string; auction_id: string; player_id: string; category_id: string | null; base_price: number; sequence: number; status: string; round: number;
  current_bid: number | null; current_team_id: string | null; bid_count: number; sold_price: number | null; sold_team_id: string | null;
}
export interface RoomState {
  server_time: string;
  auction: {
    id: string; name: string; status: "scheduled" | "live" | "paused" | "completed"; current_lot_id: string | null;
    format: AuctionFormat; current_category_id: string | null;
    /** What the big screen shows: the auction, or every team's squad. */
    display_view?: "live" | "squads"; timer_ends_at: string | null; paused_remaining_ms: number | null; started_at: string | null; ended_at: string | null };
  settings: { currency_symbol: string; allow_jump_bids: boolean; block_bids_after_timer: boolean; bid_timer_seconds: number; lot_timer_seconds: number; bid_increment_rules: { from: number; increment: number }[] };
  current: null | { lot: RoomLot; min_next_bid: number; increment: number; category: { id: string; name: string; color: string } | null; player: RoomPlayer; bids: RoomBid[] };
  teams: RoomTeam[];
  /** The category on the board, in a category-draw auction. */
  board: RoomBoard | null;
  categories: { id: string; name: string; color: string; base_price: number; total: number; sold: number; left: number }[];
  counts: { total: number; queued: number; live: number; sold: number; unsold: number; withdrawn: number; total_spent: number };
  upcoming: { id: string; sequence: number; base_price: number; full_name: string; registration_id: string; playing_role: string; category: string | null }[];
  events: { id: number; event_type: string; message: string; data: Record<string, unknown>; created_at: string }[];
  last_closed: null | {
    lot_id: string; status: "sold" | "unsold"; sold_price: number | null; closed_at: string; base_price: number;
    /** Given to the team without bidding (the last player of a category). */
    assigned: boolean; category_id: string | null;
    player: { id: string; registration_id: string; full_name: string; playing_role: string; photo_path: string | null };
    team: { id: string; name: string; short_name: string; primary_color: string; secondary_color: string; logo_path: string | null } | null;
  };
}

export type AuctionFormat = "queue" | "category_draw";

export interface BoardLot {
  id: string; status: "queued" | "live" | "sold" | "unsold"; round: number; base_price: number; sequence: number;
  sold_price: number | null; assigned: boolean;
  player: { id: string; registration_id: string; full_name: string; photo_path: string | null; playing_role: string | null };
  team: { id: string; name: string; short_name: string; primary_color: string; logo_path: string | null } | null;
}
export interface RoomBoard {
  category: { id: string; name: string; color: string; base_price: number; description: string | null };
  /** Players each team may take from this category. */
  cap: number | null;
  /** Average price paid at auction in this category so far. */
  average: number | null;
  lots: BoardLot[];
  /** Teams that can still take a player from this category. */
  open_teams: { id: string; name: string; short_name: string; primary_color: string; logo_path: string | null; purse_remaining: number }[];
  /** Set when one player and one team are left: give the player at the average price. */
  last_player: null | { lot_id: string; player_name: string; team_id: string; team_name: string; price: number; from_average: boolean; purse_remaining: number };
}
