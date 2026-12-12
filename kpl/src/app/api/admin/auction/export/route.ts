import { type NextRequest } from "next/server";
import { z } from "zod";
import { assertPermission, ForbiddenError } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { auditAs } from "@/lib/request";
import { loadAuctionReport, loadBidHistory, type ReportBid, type ReportLot, type ReportTeam } from "@/lib/auction-report";
import { brandedPdf, fileResponse, finishPdf, pdfCurrency, pdfTable, stamp, toCsv, toXlsx, type Column } from "@/lib/export";
import { formatDateTime } from "@/lib/format";
import { label } from "@/lib/labels";

export const dynamic = "force-dynamic";

const query = z.object({
  auction: z.uuid(),
  report: z.enum(["results", "sold", "unsold", "teams", "expenditure", "bids"]),
  format: z.enum(["xlsx", "csv", "pdf"]),
  team: z.uuid().optional(),
});

const LOT: Column<ReportLot>[] = [
  { header: "Lot", value: (r) => r.sequence, width: 6 },
  { header: "Player ID", value: (r) => r.registration_id, width: 13 },
  { header: "Player", value: (r) => r.full_name, width: 26 },
  { header: "Role", value: (r) => label(r.playing_role), width: 14 },
  { header: "Category", value: (r) => r.category ?? "", width: 14 },
  { header: "Base Price", value: (r) => r.base_price, width: 13, money: true },
  { header: "Status", value: (r) => label(r.status), width: 11 },
  { header: "Team", value: (r) => r.team ?? "", width: 22 },
  { header: "Sold Price", value: (r) => r.sold_price, width: 13, money: true },
  { header: "Bids", value: (r) => r.bid_count, width: 6 },
  { header: "Round", value: (r) => r.round, width: 7 },
];
const SOLD: Column<ReportLot>[] = [
  LOT[1], LOT[2], LOT[3], LOT[4], LOT[5], LOT[7], LOT[8],
  { header: "Sold At", value: (r) => (r.sold_at ? formatDateTime(r.sold_at) : ""), width: 20 },
];
const UNSOLD: Column<ReportLot>[] = [LOT[1], LOT[2], LOT[3], LOT[4], LOT[5], LOT[6], LOT[10], { header: "Notes", value: (r) => r.notes ?? "", width: 36 }];

type Member = ReportTeam["members"][number] & { team: string };
const SQUAD: Column<Member>[] = [
  { header: "Team", value: (r) => r.team, width: 22 },
  { header: "Player ID", value: (r) => r.registration_id, width: 13 },
  { header: "Player", value: (r) => r.full_name + (r.captain ? " (C)" : ""), width: 26 },
  { header: "Role", value: (r) => label(r.playing_role), width: 14 },
  { header: "Signed Via", value: (r) => label(r.acquisition), width: 12 },
  { header: "Price", value: (r) => r.price, width: 13, money: true },
];
type Spend = ReportTeam & { remaining: number; average: number; highest: string };
const SPEND: Column<Spend>[] = [
  { header: "Team", value: (r) => r.name, width: 24 },
  { header: "Purse", value: (r) => r.initial_purse, width: 14, money: true },
  { header: "Spent", value: (r) => r.purse_spent, width: 14, money: true },
  { header: "Remaining", value: (r) => r.remaining, width: 14, money: true },
  { header: "Players", value: (r) => r.players_bought, width: 9 },
  { header: "Squad Limit", value: (r) => r.squad_limit, width: 11 },
  { header: "Average Price", value: (r) => r.average, width: 14, money: true },
  { header: "Biggest Buy", value: (r) => r.highest, width: 34 },
];
const BIDS: Column<ReportBid>[] = [
  { header: "Time", value: (r) => formatDateTime(r.created_at), width: 20 },
  { header: "Player ID", value: (r) => r.registration_id, width: 13 },
  { header: "Player", value: (r) => r.full_name, width: 24 },
  { header: "Team", value: (r) => r.team, width: 22 },
  { header: "Amount", value: (r) => r.amount, width: 13, money: true },
  { header: "Round", value: (r) => r.round, width: 7 },
  { header: "Cancelled", value: (r) => (r.is_cancelled ? "Yes" : ""), width: 10 },
  { header: "Reason", value: (r) => r.cancel_reason ?? "", width: 32 },
];

const TITLES = { results: "Auction Results", sold: "Sold Players", unsold: "Unsold Players", teams: "Team Squads", expenditure: "Team Expenditure", bids: "Bid History" };

export async function GET(req: NextRequest) {
  let ctx;
  try {
    ctx = await assertPermission("view_auction_reports");
  } catch (e) {
    return new Response(e instanceof ForbiddenError ? e.message : "Sign in required", { status: e instanceof ForbiddenError ? 403 : 401 });
  }
  const parsed = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return new Response("Invalid export request", { status: 400 });
  const q = parsed.data;
  const supabase = await createClient();
  const rep = await loadAuctionReport(supabase, q.auction);
  if (!rep) return new Response("Auction not found", { status: 404 });

  const teamsIn = q.team ? rep.teams.filter((t) => t.id === q.team) : rep.teams;
  const title = q.team && teamsIn[0] ? `${teamsIn[0].name} Squad` : TITLES[q.report];
  const base = `kpl2027-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${stamp()}`;
  const cur = pdfCurrency(rep.symbol);
  const subtitle = `${rep.auction.name}. Amounts in ${cur.trim() || "the league currency"}.`;
  await auditAs(ctx.userId, "auction.report_export", "auctions", q.auction, { report: q.report, format: q.format, team: q.team ?? null });

  // Each report as one or more sheets of rows.
  type Sheet = { name: string; rows: unknown[]; cols: Column<never>[] };
  let sheets: Sheet[];
  switch (q.report) {
    case "results": sheets = [{ name: "Results", rows: rep.lots, cols: LOT as Column<never>[] }]; break;
    case "sold": sheets = [{ name: "Sold", rows: rep.lots.filter((l) => l.status === "sold"), cols: SOLD as Column<never>[] }]; break;
    case "unsold": sheets = [{ name: "Unsold", rows: rep.lots.filter((l) => l.status === "unsold" || l.status === "withdrawn"), cols: UNSOLD as Column<never>[] }]; break;
    case "bids": sheets = [{ name: "Bids", rows: await loadBidHistory(supabase, q.auction), cols: BIDS as Column<never>[] }]; break;
    case "expenditure": {
      const rows: Spend[] = rep.teams.map((t) => {
        const paid = t.members.filter((m) => m.price > 0);
        const top = paid.reduce<(typeof paid)[number] | null>((m, x) => (!m || x.price > m.price ? x : m), null);
        return { ...t, remaining: t.initial_purse - t.purse_spent, average: paid.length ? Math.round(paid.reduce((s, m) => s + m.price, 0) / paid.length) : 0,
          highest: top ? `${top.full_name} (${top.price.toLocaleString("en-IN")})` : "" };
      });
      sheets = [{ name: "Expenditure", rows, cols: SPEND as Column<never>[] }];
      break;
    }
    case "teams": {
      const flat = (t: ReportTeam): Member[] => t.members.map((m) => ({ ...m, team: t.name }));
      sheets = q.format === "csv" || teamsIn.length === 1
        ? [{ name: teamsIn.length === 1 ? teamsIn[0].short_name : "Squads", rows: teamsIn.flatMap(flat), cols: SQUAD as Column<never>[] }]
        : teamsIn.map((t) => ({ name: t.short_name, rows: flat(t), cols: SQUAD.slice(1) as Column<never>[] }));
      break;
    }
  }

  if (q.format === "csv") return fileResponse(toCsv(sheets[0].rows as never[], sheets[0].cols), `${base}.csv`, "csv");
  if (q.format === "xlsx") return fileResponse(await toXlsx(sheets as { name: string; rows: never[]; cols: Column<never>[] }[], title), `${base}.xlsx`, "xlsx");

  const doc = brandedPdf(`KPL 2027: ${title}`, subtitle, q.report === "expenditure" || q.report === "teams" ? "portrait" : "landscape");
  let y = 32;
  if (q.report === "teams") {
    for (const t of teamsIn) {
      if (y > 240) { doc.addPage(); y = 16; }
      const spent = t.members.reduce((s, m) => s + m.price, 0);
      y = pdfTable(doc, t.members.map((m) => ({ ...m, team: t.name })), SQUAD.slice(1), y,
        `${t.name}: ${t.members.length} players, ${cur}${spent.toLocaleString("en-IN")} spent, ${cur}${(t.initial_purse - t.purse_spent).toLocaleString("en-IN")} left`) + 10;
    }
  } else {
    if (q.report === "results" || q.report === "expenditure") {
      doc.setFontSize(9);
      doc.setTextColor(60, 66, 90);
      const s = rep.summary;
      doc.text(`${s.pool} in pool. ${s.sold} sold, ${s.unsold} unsold, ${s.withdrawn} withdrawn. Total spent ${cur}${s.spent.toLocaleString("en-IN")}.`, 12, y);
      y += 4;
    }
    pdfTable(doc, sheets[0].rows as never[], sheets[0].cols, y);
  }
  return fileResponse(finishPdf(doc), `${base}.pdf`, "pdf");
}
