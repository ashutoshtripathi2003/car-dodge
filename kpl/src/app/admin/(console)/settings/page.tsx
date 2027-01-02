import type { Metadata } from "next";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { isoToIstLocal } from "@/lib/format";
import { WebsiteForm, RulesForm, AuctionRulesForm, SecurityForm } from "./forms";
import { StoragePanel } from "./storage-panel";
import { SoundsForm } from "./sounds-form";
import { r2Summary } from "@/lib/r2";
import { SITE_URL } from "@/lib/env";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requireAdmin(["manage_settings", "manage_content"]);
  const supabase = await createClient();
  const [{ data: s }, { data: a }, { data: p }] = await Promise.all([
    supabase.from("site_settings").select("*").eq("id", true).single(),
    supabase.from("auction_settings").select("*").eq("id", true).single(),
    supabase.from("platform_settings").select("*").eq("id", true).maybeSingle(),
  ]);
  const superAdmin = can(ctx, "manage_settings");
  return (
    <>
      <PageHeader title="Settings" description={superAdmin ? "Website, registration, auction and security settings." : "Website content settings. Registration, auction and security rules are managed by a Super Admin."} />
      <div className="space-y-6">
        <Panel>
          <PanelHeader title="Website" description="Tournament name, dates, home page and social links." />
          <div className="p-5"><WebsiteForm initial={{
            tournament_name: s.tournament_name, short_name: s.short_name, season: s.season, tournament_starts_at: isoToIstLocal(s.tournament_starts_at),
            hero_headline: s.hero_headline, hero_subtext: s.hero_subtext, hero_image_path: s.hero_image_path, logo_path: s.logo_path, venue: s.venue, city: s.city,
            contact_email: s.contact_email ?? "", contact_phone: s.contact_phone ?? "", contact_address: s.contact_address ?? "", social_links: s.social_links ?? {},
            auction_date: isoToIstLocal(s.auction_date), auction_venue: s.auction_venue ?? "",
          }} /></div>
        </Panel>
        {superAdmin && (
          <>
            <Panel>
              <PanelHeader title="Registration" />
              <div className="p-5"><RulesForm initial={{
                registration_open: s.registration_open, registration_deadline: isoToIstLocal(s.registration_deadline), registration_prefix: s.registration_prefix,
                registration_fee: String(s.registration_fee), upi_id: s.upi_id ?? "", upi_payee_name: s.upi_payee_name ?? "", payment_qr_path: s.payment_qr_path, max_teams: String(s.max_teams),
                publish_auction_results: s.publish_auction_results, show_auction_prices: s.show_auction_prices,
                overs_per_innings: String(s.overs_per_innings), points_for_win: String(s.points_for_win), points_for_tie: String(s.points_for_tie), points_for_no_result: String(s.points_for_no_result),
              }} /></div>
            </Panel>
            <Panel>
              <PanelHeader title="Auction rules" description="Applied by the database on every bid and sale. Changes take effect immediately, including during a live auction." />
              <div className="p-5"><AuctionRulesForm initial={{
                currency_symbol: a.currency_symbol, default_purse: String(a.default_purse), min_squad_size: String(a.min_squad_size), max_squad_size: String(a.max_squad_size),
                default_base_price: String(a.default_base_price), bid_increment_rules: a.bid_increment_rules.map((r: { from: number; increment: number }) => ({ from: String(r.from), increment: String(r.increment) })),
                lot_timer_seconds: String(a.lot_timer_seconds), bid_timer_seconds: String(a.bid_timer_seconds), block_bids_after_timer: a.block_bids_after_timer,
                allow_jump_bids: a.allow_jump_bids, reserve_per_open_slot: String(a.reserve_per_open_slot),
              }} /></div>
            </Panel>
            <Panel>
              <PanelHeader title="Big screen sounds" description="Upload real recordings and music for the auction big screen. MP3 or M4A, up to 15 MB each. Empty slots use the built-in sounds." />
              <SoundsForm initial={a.display_sounds ?? {}} />
            </Panel>
            <Panel>
              <PanelHeader title="File storage" description="Where player photos, documents and website media are saved." />
              <StoragePanel summary={r2Summary()} origin={SITE_URL} />
            </Panel>
            <Panel>
              <PanelHeader title="Administrator security" />
              <div className="p-5"><SecurityForm initial={{ require_admin_mfa: p?.require_admin_mfa ?? false, admin_idle_timeout_minutes: String(p?.admin_idle_timeout_minutes ?? 30) }} enrolled={ctx.mfaEnrolled} /></div>
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
