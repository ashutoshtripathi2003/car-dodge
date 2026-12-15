import { type NextRequest } from "next/server";
import { assertPermission, ForbiddenError } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { auditAs } from "@/lib/request";
import { parsePlayerFilters, playersQuery } from "@/lib/players-query";
import { brandedPdf, fileResponse, finishPdf, pdfTable, stamp, toCsv, toXlsx, type Column } from "@/lib/export";
import { label, TSHIRT_SIZES } from "@/lib/labels";

export const dynamic = "force-dynamic";

type Row = Record<string, string | number | boolean | null>;

const PAYMENT: Record<string, string> = { pending: "To check", verified: "Verified", rejected: "Not found", offline: "Paid offline" };

const SUMMARY: Column<Row>[] = [
  { header: "Player ID", value: (r) => r.registration_id as string, width: 13 },
  { header: "Player Name", value: (r) => r.full_name as string, width: 26 },
  { header: "Flat", value: (r) => r.flat_number as string, width: 9 },
  { header: "Mobile", value: (r) => r.mobile as string, width: 13 },
  { header: "Name on Jersey", value: (r) => r.jersey_name as string, width: 17 },
  { header: "T-shirt Size", value: (r) => r.tshirt_size as string, width: 11 },
  { header: "Role", value: (r) => (r.playing_role ? label(r.playing_role as string) : ""), width: 14 },
  { header: "Payment", value: (r) => PAYMENT[r.payment_status as string] ?? "", width: 12 },
  { header: "UPI Reference", value: (r) => r.payment_utr as string, width: 15 },
  { header: "Registration Status", value: (r) => label(r.status as string), width: 18 },
  { header: "Auction Status", value: (r) => auctionLabel(r), width: 22 },
];

const FULL: Column<Row>[] = [
  ...SUMMARY.slice(0, 8),
  { header: "Amount", value: (r) => r.payment_amount as number, width: 9, money: true },
  SUMMARY[8],
  { header: "Payment Checked On", value: (r) => (r.payment_verified_at ? String(r.payment_verified_at).slice(0, 10) : ""), width: 14 },
  { header: "Payment Note", value: (r) => r.payment_note as string, width: 30 },
  ...SUMMARY.slice(9),
  { header: "Status Note", value: (r) => r.status_reason as string, width: 30 },
  { header: "Auction Eligible", value: (r) => (r.auction_eligible ? "Yes" : "No"), width: 10 },
  { header: "Category", value: (r) => r.category_name as string, width: 12 },
  { header: "Team", value: (r) => r.team_name as string, width: 20 },
  { header: "Price", value: (r) => r.team_price as number, width: 12, money: true },
  { header: "Source", value: (r) => label(r.source as string), width: 16 },
  { header: "Registered On", value: (r) => String(r.created_at).slice(0, 10), width: 12 },
  { header: "Archived", value: (r) => (r.is_archived ? "Yes" : "No"), width: 9 },
];

/** For the kit supplier: one line per approved player. */
const JERSEY: Column<Row>[] = [
  { header: "Player ID", value: (r) => r.registration_id as string, width: 13 },
  { header: "Player Name", value: (r) => r.full_name as string, width: 26 },
  { header: "Flat", value: (r) => r.flat_number as string, width: 9 },
  { header: "Name on Jersey", value: (r) => r.jersey_name as string, width: 17 },
  { header: "T-shirt Size", value: (r) => r.tshirt_size as string, width: 11 },
  { header: "Team", value: (r) => r.team_name as string, width: 20 },
];

type SizeRow = { size: string; count: number };
const SIZE_COLS: Column<SizeRow>[] = [
  { header: "T-shirt Size", value: (r) => r.size, width: 14 },
  { header: "Players", value: (r) => r.count, width: 10 },
];

function sizeTotals(rows: Row[]): SizeRow[] {
  const counts = new Map<string, number>(TSHIRT_SIZES.map((s) => [s, 0]));
  let missing = 0;
  for (const r of rows) {
    if (r.tshirt_size && counts.has(r.tshirt_size as string)) counts.set(r.tshirt_size as string, counts.get(r.tshirt_size as string)! + 1);
    else missing++;
  }
  const out = [...counts].map(([size, count]) => ({ size, count }));
  if (missing) out.push({ size: "Not given", count: missing });
  out.push({ size: "Total", count: rows.length });
  return out;
}

function auctionLabel(r: Row) {
  switch (r.auction_status) {
    case "sold":
      return `Sold to ${r.team_short_name ?? r.team_name}${r.team_price ? ` (${Number(r.team_price).toLocaleString("en-IN")})` : ""}`;
    case "eligible":
      return "Eligible, not in pool";
    case "not_in_pool":
      return "Not eligible";
    default:
      return label(r.auction_status as string);
  }
}

const PRESETS: Record<string, { status?: string; eligible?: string; title: string }> = {
  all: { title: "All players" },
  approved: { status: "approved", title: "Approved players" },
  eligible: { eligible: "1", title: "Auction-eligible players" },
  jersey: { status: "approved", title: "Jersey order" },
  filtered: { title: "Filtered players" },
};

export async function GET(req: NextRequest) {
  let ctx;
  try {
    ctx = await assertPermission("export_players");
  } catch (e) {
    return new Response(e instanceof ForbiddenError ? e.message : "Forbidden", { status: 403 });
  }
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const format = sp.format === "csv" || sp.format === "pdf" ? sp.format : "xlsx";
  const full = sp.detail === "full";
  const preset = PRESETS[sp.preset] ? sp.preset : "filtered";
  const filters = parsePlayerFilters(
    preset === "filtered" ? sp : { status: PRESETS[preset].status, eligible: PRESETS[preset].eligible, role: sp.role, sort: "id" },
  );
  filters.sort = sp.sort ? filters.sort : "id";

  const supabase = await createClient();
  const rows: Row[] = [];
  // Page through results so large squads export completely.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await playersQuery(supabase, filters).range(from, from + 999);
    if (error) return new Response("Export failed. Try again.", { status: 500 });
    rows.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < 1000) break;
  }

  const jersey = preset === "jersey";
  if (jersey) rows.sort((a, b) => String(a.team_name ?? "~").localeCompare(String(b.team_name ?? "~")) || String(a.full_name).localeCompare(String(b.full_name)));
  const cols = jersey ? JERSEY : full ? FULL : SUMMARY;
  const roleTitle = filters.role ? `, ${label(filters.role)}s` : "";
  const title = `${PRESETS[preset].title}${roleTitle}`;
  const base = `kpl2027-players-${preset}${filters.role ? `-${filters.role}` : ""}${full ? "-full" : ""}-${stamp()}`;

  await auditAs(ctx.userId, "players.export", "players", null, { format, preset, full, filters, rows: rows.length });

  if (format === "csv") return fileResponse(toCsv(rows, cols), `${base}.csv`, "csv");
  if (format === "xlsx" && jersey) {
    return fileResponse(
      await toXlsx<Row | SizeRow>([
        { name: "Jerseys", rows, cols: cols as Column<Row | SizeRow>[] },
        { name: "Size totals", rows: sizeTotals(rows), cols: SIZE_COLS as Column<Row | SizeRow>[] },
      ], title),
      `${base}.xlsx`, "xlsx",
    );
  }
  if (format === "xlsx") {
    const sheets = [{ name: "Players", rows, cols }];
    if (sp.split === "role") {
      for (const role of ["batsman", "bowler", "all_rounder", "wicketkeeper"]) {
        sheets.push({ name: label(role), rows: rows.filter((r) => r.playing_role === role), cols });
      }
    }
    return fileResponse(await toXlsx(sheets, title), `${base}.xlsx`, "xlsx");
  }
  const sizes = jersey ? `: ${sizeTotals(rows).filter((s) => s.count && s.size !== "Total").map((s) => `${s.size} ${s.count}`).join(", ")}` : "";
  const doc = brandedPdf(`KPL 2027: ${title}`, `${rows.length} players${sizes}`);
  pdfTable(doc, rows, jersey ? JERSEY : full ? FULL.filter((c) => !["Payment Note", "Status Note", "Archived", "Source"].includes(c.header)) : SUMMARY);
  return fileResponse(finishPdf(doc), `${base}.pdf`, "pdf");
}
