import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadAuctionReport, loadBidHistory } from "@/lib/auction-report";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Stat } from "@/components/admin/stat";
import { PurseChart } from "@/components/admin/charts";
import { TeamCrest } from "@/components/public/team-crest";
import { cn } from "@/components/ui/cn";
import { formatDateTime, formatMoney, formatTime } from "@/lib/format";
import { label } from "@/lib/labels";
import { ExportMenu, ReverseSaleButton, ResultsFilter } from "./client";

export const metadata: Metadata = { title: "Auction reports" };

const TABS = [["results", "Results"], ["teams", "Team squads"], ["bids", "Bid history"]] as const;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireAdmin("view_auction_reports");
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: auctions } = await supabase.from("auctions").select("id, name, status").order("created_at", { ascending: false });
  if (!auctions?.length) {
    return (<><PageHeader title="Auction reports" /><Panel><EmptyState icon={<BarChart3 className="size-6" />} title="No auctions yet">Reports appear here once an auction has been created.</EmptyState></Panel></>);
  }
  const auctionId = auctions.some((a) => a.id === sp.auction) ? sp.auction! : auctions[0].id;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "results";
  const status = ["sold", "unsold", "withdrawn", "queued"].includes(sp.status ?? "") ? sp.status! : "";
  const rep = (await loadAuctionReport(supabase, auctionId))!;
  const bids = tab === "bids" ? await loadBidHistory(supabase, auctionId) : [];
  const sym = rep.symbol;
  const s = rep.summary;
  const href = (p: Record<string, string>) => `/admin/auction/reports?${new URLSearchParams({ auction: auctionId, tab, ...p })}`;
  const lots = rep.lots.filter((l) => !status || l.status === status || (status === "queued" && l.status === "live"));
  const reverse = can(ctx, "reverse_sales");

  return (
    <>
      <PageHeader title="Auction reports" description={rep.auction.status === "live" ? "The auction is live. Figures update when you reload." : undefined}
        actions={<>
          {auctions.length > 1 && (
            <nav aria-label="Auction" className="flex gap-1">{auctions.map((a) => <Link key={a.id} href={`/admin/auction/reports?auction=${a.id}`} className={cn("rounded-lg px-3 py-1.5 text-sm", a.id === auctionId ? "bg-gold/15 text-gold-light" : "text-mist hover:bg-white/5")}>{a.name}</Link>)}</nav>
          )}
          <ExportMenu auctionId={auctionId} />
        </>} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Players sold" value={s.sold} note={`of ${s.pool} in the pool`} accent />
        <Stat label="Unsold" value={s.unsold} note={s.withdrawn ? `${s.withdrawn} withdrawn` : undefined} />
        <Stat label="Still to auction" value={s.queued} />
        <Stat label="Total spent" value={formatMoney(s.spent, sym)} note={s.sold ? `Average ${formatMoney(s.average, sym)}` : undefined} />
        <Stat label="Biggest buy" value={s.highest ? formatMoney(s.highest.sold_price, sym) : "—"} note={s.highest ? `${s.highest.full_name} to ${s.highest.team_short}` : undefined} />
      </div>

      {rep.teams.length > 0 && (
        <Panel className="mt-6">
          <PanelHeader title="Team purses" />
          <div className="p-5"><PurseChart currency={sym} data={rep.teams.map((t) => ({ name: t.short_name, spent: t.purse_spent, remaining: t.initial_purse - t.purse_spent }))} /></div>
        </Panel>
      )}

      <nav className="mt-8 flex gap-1 border-b border-line" aria-label="Report">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin/auction/reports?${new URLSearchParams({ auction: auctionId, tab: k })}`} aria-current={tab === k ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-4 py-2.5 text-sm font-medium", tab === k ? "border-gold text-paper" : "border-transparent text-steel hover:text-mist")}>{l}</Link>
        ))}
      </nav>

      {tab === "results" && (
        <Panel className="mt-4">
          <ResultsFilter value={status} counts={{ "": s.pool, sold: s.sold, unsold: s.unsold, withdrawn: s.withdrawn, queued: s.queued }} hrefs={Object.fromEntries(["", "sold", "unsold", "withdrawn", "queued"].map((k) => [k, href(k ? { status: k } : {})]))} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-steel"><tr className="border-b border-line">
                <th className="px-5 py-3 font-medium">Lot</th><th className="px-3 py-3 font-medium">Player</th><th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 text-right font-medium">Base</th><th className="px-3 py-3 font-medium">Result</th><th className="px-3 py-3 text-right font-medium">Price</th><th className="px-3 py-3 text-right font-medium">Bids</th>{reverse && <th className="px-5 py-3" />}
              </tr></thead>
              <tbody className="divide-y divide-line/60">
                {lots.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-2.5 tabular text-steel">{l.sequence}</td>
                    <td className="px-3 py-2.5"><p className="font-medium">{l.full_name}</p><p className="text-xs text-steel">{l.registration_id}, {label(l.playing_role)}</p></td>
                    <td className="px-3 py-2.5 text-mist">{l.category ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular text-mist">{formatMoney(l.base_price, sym)}</td>
                    <td className="px-3 py-2.5"><Badge tone={STATUS_TONE[l.status] ?? "neutral"}>{label(l.status)}</Badge>{l.team && <span className="ml-2">{l.team}</span>}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular">{l.sold_price !== null ? formatMoney(l.sold_price, sym) : ""}</td>
                    <td className="px-3 py-2.5 text-right tabular text-steel">{l.bid_count || ""}</td>
                    {reverse && <td className="px-5 py-2.5 text-right">{l.status === "sold" && <ReverseSaleButton lotId={l.id} player={l.full_name} team={l.team ?? ""} price={formatMoney(l.sold_price, sym)} />}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {!lots.length && <p className="px-5 py-6 text-sm text-steel">Nothing to show here yet.</p>}
          </div>
        </Panel>
      )}

      {tab === "teams" && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {rep.teams.map((t) => {
            const spentHere = t.members.reduce((x, m) => x + m.price, 0);
            return (
              <Panel key={t.id} as="article">
                <div className="flex items-center gap-3 border-b border-line px-5 py-4">
                  <TeamCrest name={t.name} shortName={t.short_name} logoPath={t.logo_path} primary={t.primary_color} secondary={t.secondary_color} className="size-11 text-sm" />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-xl">{t.name}</h2>
                    <p className="text-xs text-steel tabular">{t.members.length}/{t.squad_limit} players, {formatMoney(spentHere, sym)} spent, {formatMoney(t.initial_purse - t.purse_spent, sym)} left</p>
                  </div>
                  <ExportMenu auctionId={auctionId} team={t.id} compact />
                </div>
                {t.members.length ? (
                  <ul className="divide-y divide-line/60 text-sm">
                    {t.members.map((m) => (
                      <li key={m.player_id} className="flex items-center gap-3 px-5 py-2">
                        <span className="min-w-0 flex-1 truncate">{m.full_name}{m.captain && <span className="ml-1.5 text-xs text-gold">Captain</span>}<span className="ml-2 text-xs text-steel">{label(m.playing_role)}</span></span>
                        {m.acquisition !== "auction" && <span className="text-xs text-steel">{label(m.acquisition)}</span>}
                        <span className="w-28 text-right tabular">{formatMoney(m.price, sym)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-5 py-4 text-sm text-steel">No players yet.</p>}
              </Panel>
            );
          })}
        </div>
      )}

      {tab === "bids" && (
        <Panel className="mt-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-steel"><tr className="border-b border-line"><th className="px-5 py-3 font-medium">Time</th><th className="px-3 py-3 font-medium">Player</th><th className="px-3 py-3 font-medium">Team</th><th className="px-3 py-3 text-right font-medium">Amount</th><th className="px-5 py-3 font-medium">Note</th></tr></thead>
              <tbody className="divide-y divide-line/60">
                {[...bids].reverse().map((b) => (
                  <tr key={b.id} className={cn(b.is_cancelled && "text-steel")}>
                    <td className="px-5 py-2 text-xs text-steel" title={formatDateTime(b.created_at)}>{formatTime(b.created_at)}</td>
                    <td className="px-3 py-2">{b.full_name}{b.round > 1 && <span className="ml-2 text-xs text-steel">Round {b.round}</span>}</td>
                    <td className="px-3 py-2">{b.team}</td>
                    <td className={cn("px-3 py-2 text-right tabular", b.is_cancelled && "line-through")}>{formatMoney(b.amount, sym)}</td>
                    <td className="px-5 py-2 text-xs">{b.is_cancelled ? `Cancelled: ${b.cancel_reason ?? ""}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!bids.length && <p className="px-5 py-6 text-sm text-steel">No bids yet.</p>}
          </div>
        </Panel>
      )}
    </>
  );
}
