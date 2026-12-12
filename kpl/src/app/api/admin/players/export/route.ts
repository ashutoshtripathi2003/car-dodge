import { type NextRequest } from "next/server";
import { assertPermission, ForbiddenError } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { auditAs } from "@/lib/request";
import { parsePlayerFilters, playersQuery } from "@/lib/players-query";
import { brandedPdf, fileResponse, finishPdf, pdfTable, stamp, toCsv, toXlsx, type Column } from "@/lib/export";
import { label } from "@/lib/labels";

export const dynamic = "force-dynamic";

type Row = Record<string, string | number | boolean | null>;

const SUMMARY: Column<Row>[] = [
  { header: "Player ID", value: (r) => r.registration_id as string, width: 13 },
  { header: "Player Name", value: (r) => r.full_name as string, width: 26 },
  { header: "Age", value: (r) => r.age as number, width: 6 },
  { header: "Mobile", value: (r) => r.mobile as string, width: 13 },
  { header: "Role", value: (r) => label(r.playing_role as string), width: 14 },
  { header: "Batting Style", value: (r) => label(r.batting_style as string), width: 14 },
  { header: "Bowling Style", value: (r) => label(r.bowling_style as string), width: 17 },
  { header: "Experience", value: (r) => (r.experience_years === null ? "" : `${r.experience_years} yrs`), width: 11 },
  { header: "Registration Status", value: (r) => label(r.status as string), width: 18 },
  { header: "Auction Status", value: (r) => auctionLabel(r), width: 22 },
];

const FULL: Column<Row>[] = [
  ...SUMMARY.slice(0, 4),
  { header: "WhatsApp", value: (r) => r.whatsapp as string, width: 13 },
  { header: "Email", value: (r) => r.email as string, width: 26 },
  { header: "Date of Birth", value: (r) => r.date_of_birth as string, width: 12 },
  { header: "Gender", value: (r) => label(r.gender as string), width: 9 },
  { header: "City", value: (r) => r.city as string, width: 16 },
  { header: "Address", value: (r) => r.address as string, width: 30 },
  ...SUMMARY.slice(4, 8),
  { header: "Skill Level", value: (r) => label(r.skill_level as string), width: 13 },
  { header: "Preferred Position", value: (r) => r.preferred_position as string, width: 18 },
  { header: "About", value: (r) => r.experience_summary as string, width: 40 },
  { header: "Previous Tournaments", value: (r) => r.previous_tournaments as string, width: 40 },
  { header: "Achievements", value: (r) => r.achievements as string, width: 40 },
  ...SUMMARY.slice(8),
  { header: "Status Note", value: (r) => r.status_reason as string, width: 30 },
  { header: "Auction Eligible", value: (r) => (r.auction_eligible ? "Yes" : "No"), width: 10 },
  { header: "Category", value: (r) => r.category_name as string, width: 12 },
  { header: "Team", value: (r) => r.team_name as string, width: 20 },
  { header: "Price", value: (r) => r.team_price as number, width: 12, money: true },
  { header: "Source", value: (r) => label(r.source as string), width: 16 },
  { header: "Registered On", value: (r) => String(r.created_at).slice(0, 10), width: 12 },
  { header: "Archived", value: (r) => (r.is_archived ? "Yes" : "No"), width: 9 },
];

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

  const cols = full ? FULL : SUMMARY;
  const roleTitle = filters.role ? `, ${label(filters.role)}s` : "";
  const title = `${PRESETS[preset].title}${roleTitle}`;
  const base = `kpl2027-players-${preset}${filters.role ? `-${filters.role}` : ""}${full ? "-full" : ""}-${stamp()}`;

  await auditAs(ctx.userId, "players.export", "players", null, { format, preset, full, filters, rows: rows.length });

  if (format === "csv") return fileResponse(toCsv(rows, cols), `${base}.csv`, "csv");
  if (format === "xlsx") {
    const sheets = [{ name: "Players", rows, cols }];
    if (sp.split === "role") {
      for (const role of ["batsman", "bowler", "all_rounder", "wicketkeeper"]) {
        sheets.push({ name: label(role), rows: rows.filter((r) => r.playing_role === role), cols });
      }
    }
    return fileResponse(await toXlsx(sheets, title), `${base}.xlsx`, "xlsx");
  }
  const doc = brandedPdf(`KPL 2027: ${title}`, `${rows.length} players`);
  pdfTable(doc, rows, full ? FULL.filter((c) => !["Address", "About", "Previous Tournaments", "Achievements", "Status Note"].includes(c.header)) : SUMMARY);
  return fileResponse(finishPdf(doc), `${base}.pdf`, "pdf");
}
