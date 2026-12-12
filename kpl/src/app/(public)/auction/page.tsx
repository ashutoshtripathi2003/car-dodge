import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/public/section";
import { LiveTicker } from "@/components/public/live-ticker";
import { RichText } from "@/components/ui/misc";
import { getAuctionResults, getAuctionSettingsPublic, getPage, getSiteSettings } from "@/lib/public-data";
import { formatDateTime, formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";

export const revalidate = 30;
export const metadata: Metadata = { title: "Player auction" };

export default async function AuctionPage() {
  const [page, settings, auction, results] = await Promise.all([
    getPage("auction_info"),
    getSiteSettings(),
    getAuctionSettingsPublic(),
    getAuctionResults(),
  ]);
  const sym = auction?.currency_symbol ?? "₹";
  const sold = results.filter((r) => r.status === "sold");
  const unsold = results.filter((r) => r.status === "unsold");
  const byTeam = new Map<string, typeof sold>();
  for (const r of sold) byTeam.set(r.team_name ?? "—", [...(byTeam.get(r.team_name ?? "—") ?? []), r]);

  return (
    <>
      <PageHero title={page?.title ?? "The player auction"} intro={page?.subtitle ?? "How KPL 2027 squads are built."} />
      <div className="mx-auto w-full max-w-7xl space-y-14 px-4 py-14 sm:px-6">
        {settings.publish_auction_results && <LiveTicker currency={sym} />}

        <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
          {page && <RichText text={page.body} className="text-lg" />}
          <aside className="self-start rounded-2xl border border-line bg-night/60 p-6">
            <h2 className="font-display text-3xl font-bold">Auction rules</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <Row k="Date" v={settings.auction_date ? formatDateTime(settings.auction_date) : "To be announced"} />
              <Row k="Venue" v={settings.auction_venue ?? "To be announced"} />
              {auction && (
                <>
                  <Row k="Purse per team" v={formatMoney(auction.default_purse, sym)} />
                  <Row k="Squad size" v={`${auction.min_squad_size} to ${auction.max_squad_size} players`} />
                  <Row k="Bidding clock" v={auction.bid_timer_seconds ? `${auction.bid_timer_seconds} seconds after each bid` : "Closed by the auctioneer"} />
                  <div>
                    <dt className="text-steel">Bid increments</dt>
                    <dd className="mt-1 space-y-1">
                      {[...auction.bid_increment_rules]
                        .sort((a, b) => a.from - b.from)
                        .map((r) => (
                          <p key={r.from}>
                            From {formatMoney(r.from, sym)}: <span className="font-semibold text-paper">+{formatMoney(r.increment, sym)}</span>
                          </p>
                        ))}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </aside>
        </div>

        {settings.publish_auction_results && sold.length > 0 && (
          <section>
            <h2 className="font-display text-5xl font-extrabold">Auction results</h2>
            <p className="mt-2 text-mist">
              {sold.length} players sold{unsold.length ? `, ${unsold.length} unsold` : ""}.
            </p>
            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              {[...byTeam.entries()].map(([team, list]) => (
                <section key={team} className="overflow-hidden rounded-2xl border border-line">
                  <h3 className="flex items-center justify-between border-b border-line bg-night px-5 py-3 font-display text-2xl font-bold" style={{ boxShadow: `inset 4px 0 0 ${list[0].team_color}` }}>
                    {list[0].team_slug ? <Link href={`/teams/${list[0].team_slug}`} className="hover:text-gold-light">{team}</Link> : team}
                    <span className="text-sm font-medium text-steel">{list.length} players</span>
                  </h3>
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-line">
                      {list.map((p) => (
                        <tr key={p.lot_id}>
                          <td className="px-5 py-2.5 font-medium">{p.full_name}</td>
                          <td className="px-3 py-2.5 text-steel">{p.playing_role ? label(p.playing_role) : ""}</td>
                          <td className="px-5 py-2.5 text-right font-semibold text-gold-light tabular">{p.sold_price !== null ? formatMoney(p.sold_price, sym) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line/60 pb-3">
      <dt className="text-steel">{k}</dt>
      <dd className="text-right font-semibold">{v}</dd>
    </div>
  );
}
