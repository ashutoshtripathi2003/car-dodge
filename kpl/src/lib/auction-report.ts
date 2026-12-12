import "server-only";
import { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export interface ReportLot {
  id: string; sequence: number; status: string; round: number; base_price: number; sold_price: number | null; bid_count: number;
  sold_at: string | null; notes: string | null; category: string | null; player_id: string; registration_id: string; full_name: string;
  playing_role: string; city: string | null; team_id: string | null; team: string | null; team_short: string | null;
}
export interface ReportTeam {
  id: string; name: string; short_name: string; logo_path: string | null; primary_color: string; secondary_color: string;
  initial_purse: number; purse_spent: number; players_bought: number; squad_limit: number;
  members: { player_id: string; registration_id: string; full_name: string; playing_role: string; acquisition: string; price: number; captain: boolean }[];
}
export interface ReportBid { id: number; created_at: string; round: number; amount: number; is_cancelled: boolean; cancel_reason: string | null; full_name: string; registration_id: string; team: string; team_short: string }
export interface AuctionReport {
  auction: { id: string; name: string; status: string; started_at: string | null; ended_at: string | null };
  symbol: string;
  lots: ReportLot[];
  teams: ReportTeam[];
  summary: { pool: number; sold: number; unsold: number; withdrawn: number; queued: number; spent: number; highest: ReportLot | null; average: number };
}

const page = async <T,>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) => {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
};

/** Everything the reports page and exports need, read with the admin's own session (RLS applies). */
export async function loadAuctionReport(supabase: Supa, auctionId: string): Promise<AuctionReport | null> {
  const { data: auction } = await supabase.from("auctions").select("id, name, status, started_at, ended_at").eq("id", auctionId).maybeSingle();
  if (!auction) return null;
  const [lots, { data: teams }, members, { data: cats }, { data: settings }] = await Promise.all([
    page((a, b) => supabase.from("auction_lots").select("id, sequence, status, round, base_price, sold_price, bid_count, sold_at, notes, category_id, sold_team_id, players(id, registration_id, full_name, playing_role, city)")
      .eq("auction_id", auctionId).order("sequence").range(a, b)),
    supabase.from("teams").select("id, name, short_name, logo_path, primary_color, secondary_color, initial_purse, purse_spent, players_bought, max_squad_size, captain_player_id").order("sort_order").order("name"),
    page((a, b) => supabase.from("team_members").select("team_id, acquisition, price, players(id, registration_id, full_name, playing_role)").order("created_at").range(a, b)),
    supabase.from("player_categories").select("id, name"),
    supabase.from("auction_settings").select("currency_symbol, max_squad_size").maybeSingle(),
  ]);
  const catName = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const teamById = new Map((teams ?? []).map((t) => [t.id, t]));
  type P = { id: string; registration_id: string; full_name: string; playing_role: string; city?: string | null };
  const rows: ReportLot[] = (lots as Record<string, unknown>[]).map((l) => {
    const p = l.players as P;
    const t = l.sold_team_id ? teamById.get(l.sold_team_id as string) : null;
    return {
      id: l.id as string, sequence: l.sequence as number, status: l.status as string, round: l.round as number, base_price: l.base_price as number,
      sold_price: l.sold_price as number | null, bid_count: l.bid_count as number, sold_at: l.sold_at as string | null, notes: l.notes as string | null,
      category: l.category_id ? catName.get(l.category_id as string) ?? null : null, player_id: p.id, registration_id: p.registration_id,
      full_name: p.full_name, playing_role: p.playing_role, city: p.city ?? null, team_id: t?.id ?? null, team: t?.name ?? null, team_short: t?.short_name ?? null,
    };
  });
  const sold = rows.filter((r) => r.status === "sold");
  const spent = sold.reduce((s, r) => s + (r.sold_price ?? 0), 0);
  return {
    auction,
    symbol: settings?.currency_symbol ?? "₹",
    lots: rows,
    teams: (teams ?? []).map((t) => ({
      id: t.id, name: t.name, short_name: t.short_name, logo_path: t.logo_path, primary_color: t.primary_color, secondary_color: t.secondary_color,
      initial_purse: t.initial_purse, purse_spent: t.purse_spent, players_bought: t.players_bought, squad_limit: t.max_squad_size ?? settings?.max_squad_size ?? 0,
      members: (members as Record<string, unknown>[]).filter((m) => m.team_id === t.id).map((m) => {
        const p = m.players as P;
        return { player_id: p.id, registration_id: p.registration_id, full_name: p.full_name, playing_role: p.playing_role, acquisition: m.acquisition as string, price: m.price as number, captain: t.captain_player_id === p.id };
      }),
    })),
    summary: {
      pool: rows.length, sold: sold.length, unsold: rows.filter((r) => r.status === "unsold").length, withdrawn: rows.filter((r) => r.status === "withdrawn").length,
      queued: rows.filter((r) => r.status === "queued" || r.status === "live").length, spent,
      highest: sold.reduce<ReportLot | null>((m, r) => (!m || (r.sold_price ?? 0) > (m.sold_price ?? 0) ? r : m), null),
      average: sold.length ? Math.round(spent / sold.length) : 0,
    },
  };
}

export async function loadBidHistory(supabase: Supa, auctionId: string): Promise<ReportBid[]> {
  const [bids, { data: teams }] = await Promise.all([
    page((a, b) => supabase.from("bids").select("id, created_at, round, amount, is_cancelled, cancel_reason, team_id, auction_lots(players(full_name, registration_id))")
      .eq("auction_id", auctionId).order("id").range(a, b)),
    supabase.from("teams").select("id, name, short_name"),
  ]);
  const t = new Map((teams ?? []).map((x) => [x.id, x]));
  return (bids as Record<string, unknown>[]).map((b) => {
    const p = (b.auction_lots as { players: { full_name: string; registration_id: string } }).players;
    const team = t.get(b.team_id as string);
    return { id: b.id as number, created_at: b.created_at as string, round: b.round as number, amount: b.amount as number, is_cancelled: b.is_cancelled as boolean,
      cancel_reason: b.cancel_reason as string | null, full_name: p.full_name, registration_id: p.registration_id, team: team?.name ?? "", team_short: team?.short_name ?? "" };
  });
}
