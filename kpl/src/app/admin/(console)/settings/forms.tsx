"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { MediaUpload } from "@/components/admin/media-upload";
import { PaymentQrUpload } from "@/components/admin/payment-qr-upload";
import type { ActionResult } from "@/lib/errors";
import { saveAuctionSettings, saveRules, saveSecurity, saveWebsite } from "./actions";

function useSave<T>(action: (v: T) => Promise<ActionResult<unknown>>) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const save = (v: T) => start(async () => {
    const r = await action(v);
    if (r.ok) { setErrors({}); toast.success(r.message); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
  });
  return { errors, busy, save };
}

const SOCIALS = [["instagram", "Instagram"], ["facebook", "Facebook"], ["youtube", "YouTube"], ["x", "X"], ["whatsapp", "WhatsApp channel"]] as const;

type Website = {
  tournament_name: string; short_name: string; season: string; tournament_starts_at: string; hero_headline: string; hero_subtext: string;
  hero_image_path: string | null; logo_path: string | null; venue: string; city: string; contact_email: string; contact_phone: string; contact_address: string;
  social_links: Record<string, string>; auction_date: string; auction_venue: string;
};

export function WebsiteForm({ initial }: { initial: Website }) {
  const [v, setV] = useState(initial);
  const { errors, busy, save } = useSave(saveWebsite);
  const f = (k: keyof Website) => ({ id: `ws-${k}`, value: String(v[k] ?? ""), onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value })), "aria-invalid": Boolean(errors[k]) || undefined });
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(v); }} noValidate>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Tournament name" htmlFor="ws-tournament_name" error={errors.tournament_name} className="lg:col-span-2"><Input {...f("tournament_name")} /></Field>
        <Field label="Short name" htmlFor="ws-short_name" error={errors.short_name}><Input {...f("short_name")} /></Field>
        <Field label="Season" htmlFor="ws-season" error={errors.season}><Input {...f("season")} /></Field>
        <Field label="Opening match (IST)" htmlFor="ws-tournament_starts_at" error={errors.tournament_starts_at} hint="Drives the home page countdown"><Input type="datetime-local" {...f("tournament_starts_at")} /></Field>
        <Field label="Venue" htmlFor="ws-venue" error={errors.venue}><Input {...f("venue")} /></Field>
        <Field label="City" htmlFor="ws-city" error={errors.city}><Input {...f("city")} /></Field>
        <Field label="Auction date (IST)" htmlFor="ws-auction_date" error={errors.auction_date}><Input type="datetime-local" {...f("auction_date")} /></Field>
        <Field label="Auction venue" htmlFor="ws-auction_venue" error={errors.auction_venue} className="lg:col-span-2"><Input {...f("auction_venue")} /></Field>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="Hero headline" htmlFor="ws-hero_headline" error={errors.hero_headline}><Input {...f("hero_headline")} /></Field>
        <Field label="Hero text" htmlFor="ws-hero_subtext" error={errors.hero_subtext}><Textarea rows={2} className="min-h-11" {...f("hero_subtext")} /></Field>
      </div>
      <div className="flex flex-wrap gap-10">
        <div><p className="mb-2 text-sm font-medium text-mist">League logo</p><MediaUpload folder="site" value={v.logo_path} onChange={(p) => setV((s) => ({ ...s, logo_path: p }))} hint="Replaces the built-in crest" /></div>
        <div><p className="mb-2 text-sm font-medium text-mist">Hero photo</p><MediaUpload folder="site" aspect="wide" value={v.hero_image_path} onChange={(p) => setV((s) => ({ ...s, hero_image_path: p }))} hint="Optional. Wide stadium photo, at least 1920px" /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Contact email" htmlFor="ws-contact_email" error={errors.contact_email}><Input type="email" {...f("contact_email")} /></Field>
        <Field label="Contact phone" htmlFor="ws-contact_phone" error={errors.contact_phone}><Input type="tel" {...f("contact_phone")} /></Field>
        <Field label="Address" htmlFor="ws-contact_address" error={errors.contact_address}><Input {...f("contact_address")} /></Field>
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <legend className="mb-2 text-sm font-semibold">Social links</legend>
        {SOCIALS.map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`ws-social-${k}`}>
            <Input id={`ws-social-${k}`} type="url" placeholder="https://" value={v.social_links[k] ?? ""} onChange={(e) => setV((s) => ({ ...s, social_links: { ...s.social_links, [k]: e.target.value } }))} />
          </Field>
        ))}
        {errors.social_links && <p role="alert" className="text-sm text-danger sm:col-span-2 lg:col-span-5">{errors.social_links[0]}</p>}
      </fieldset>
      <div className="flex justify-end border-t border-line pt-5"><Button type="submit" loading={busy}>Save website settings</Button></div>
    </form>
  );
}

type Rules = {
  registration_open: boolean; registration_deadline: string; registration_prefix: string; registration_fee: string; upi_id: string;
  upi_payee_name: string; payment_qr_path: string | null; max_teams: string; publish_auction_results: boolean; show_auction_prices: boolean; overs_per_innings: string;
  points_for_win: string; points_for_tie: string; points_for_no_result: string;
};

export function RulesForm({ initial }: { initial: Rules }) {
  const [v, setV] = useState(initial);
  const { errors, busy, save } = useSave(saveRules);
  const t = (k: keyof Rules) => ({ id: `rl-${k}`, value: String(v[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value })) });
  const c = (k: keyof Rules) => ({ id: `rl-${k}`, checked: Boolean(v[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.checked })) });
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(v); }} noValidate>
      <fieldset className="space-y-4">
        <legend className="mb-2 text-sm font-semibold">Registration</legend>
        <Checkbox {...c("registration_open")} label="Accept new registrations" description="When off, the registration form is replaced by a closed notice." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Closes at (IST)" htmlFor="rl-registration_deadline" error={errors.registration_deadline} hint="Optional"><Input type="datetime-local" {...t("registration_deadline")} /></Field>
          <Field label="Registration ID prefix" htmlFor="rl-registration_prefix" error={errors.registration_prefix} hint={`Next IDs look like ${v.registration_prefix || "KPL27"}-0001`}><Input {...t("registration_prefix")} /></Field>
          <Field label="Registration fee (₹)" htmlFor="rl-registration_fee" error={errors.registration_fee}><Input type="number" min={1} inputMode="numeric" {...t("registration_fee")} /></Field>
          <Field label="Number of teams" htmlFor="rl-max_teams" error={errors.max_teams} hint="New teams are refused past this"><Input type="number" min={2} max={20} {...t("max_teams")} /></Field>
        </div>
      </fieldset>
      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-semibold">UPI payment</legend>
        <p className="max-w-2xl text-sm text-steel">
          Players scan the QR code, pay the fee, and enter the 12-digit UPI reference (UTR) from their payment app.
          Upload the QR code from the committee&apos;s bank or UPI business app: the UPI ID inside it is filled in below, so phones also get a one-tap pay button.
          Until a QR code or UPI ID is saved, the form shows an empty QR space and players cannot submit.
        </p>
        <PaymentQrUpload
          value={v.payment_qr_path}
          onChange={(path, found) => setV((s) => ({
            ...s,
            payment_qr_path: path,
            upi_id: found?.upiId ?? s.upi_id,
            upi_payee_name: found?.payee && !s.upi_payee_name ? found.payee : s.upi_payee_name,
          }))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="UPI ID" htmlFor="rl-upi_id" error={errors.upi_id} hint="For example kplcommittee@okaxis"><Input autoComplete="off" spellCheck={false} {...t("upi_id")} /></Field>
          <Field label="Name shown to the payer" htmlFor="rl-upi_payee_name" error={errors.upi_payee_name} hint="Optional. Defaults to the tournament name"><Input {...t("upi_payee_name")} /></Field>
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold">Auction visibility</legend>
        <Checkbox {...c("publish_auction_results")} label="Show live auction and results on the public website" description="Off keeps everything about the auction private until you are ready." />
        <Checkbox {...c("show_auction_prices")} label="Show sale prices publicly" />
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Matches and points</legend>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Overs per innings" htmlFor="rl-overs_per_innings" error={errors.overs_per_innings}><Input type="number" min={1} {...t("overs_per_innings")} /></Field>
          <Field label="Points for a win" htmlFor="rl-points_for_win"><Input type="number" min={0} {...t("points_for_win")} /></Field>
          <Field label="Points for a tie" htmlFor="rl-points_for_tie"><Input type="number" min={0} {...t("points_for_tie")} /></Field>
          <Field label="Points for no result" htmlFor="rl-points_for_no_result"><Input type="number" min={0} {...t("points_for_no_result")} /></Field>
        </div>
      </fieldset>
      <div className="flex justify-end border-t border-line pt-5"><Button type="submit" loading={busy}>Save rules</Button></div>
    </form>
  );
}

type Auction = {
  currency_symbol: string; default_purse: string; min_squad_size: string; max_squad_size: string; default_base_price: string;
  bid_increment_rules: { from: string; increment: string }[]; lot_timer_seconds: string; bid_timer_seconds: string;
  block_bids_after_timer: boolean; allow_jump_bids: boolean; reserve_per_open_slot: string;
};

export function AuctionRulesForm({ initial }: { initial: Auction }) {
  const [v, setV] = useState(initial);
  const { errors, busy, save } = useSave(saveAuctionSettings);
  const t = (k: keyof Auction) => ({ id: `au-${k}`, value: String(v[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value })) });
  const setRule = (i: number, k: "from" | "increment", val: string) => setV((s) => ({ ...s, bid_increment_rules: s.bid_increment_rules.map((r, j) => (j === i ? { ...r, [k]: val } : r)) }));
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(v); }} noValidate>
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Field label="Currency symbol" htmlFor="au-currency_symbol" error={errors.currency_symbol}><Input {...t("currency_symbol")} /></Field>
        <Field label="Default purse" htmlFor="au-default_purse" error={errors.default_purse}><Input type="number" {...t("default_purse")} /></Field>
        <Field label="Default base price" htmlFor="au-default_base_price" error={errors.default_base_price}><Input type="number" {...t("default_base_price")} /></Field>
        <Field label="Minimum squad" htmlFor="au-min_squad_size" error={errors.min_squad_size}><Input type="number" {...t("min_squad_size")} /></Field>
        <Field label="Maximum squad" htmlFor="au-max_squad_size" error={errors.max_squad_size}><Input type="number" {...t("max_squad_size")} /></Field>
        <Field label="Reserve per open slot" htmlFor="au-reserve_per_open_slot" error={errors.reserve_per_open_slot} hint="Kept back per unfilled minimum slot"><Input type="number" {...t("reserve_per_open_slot")} /></Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Bid increments</legend>
        <p className="mb-3 text-xs text-steel">Each rule applies from its starting amount until the next rule.</p>
        <div className="space-y-2">
          {v.bid_increment_rules.map((r, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field label="From" htmlFor={`au-from-${i}`} className="w-44"><Input id={`au-from-${i}`} type="number" min={0} value={r.from} onChange={(e) => setRule(i, "from", e.target.value)} /></Field>
              <Field label="Increment" htmlFor={`au-inc-${i}`} className="w-44"><Input id={`au-inc-${i}`} type="number" min={1} value={r.increment} onChange={(e) => setRule(i, "increment", e.target.value)} /></Field>
              <Button type="button" variant="ghost" aria-label="Remove rule" disabled={v.bid_increment_rules.length === 1} onClick={() => setV((s) => ({ ...s, bid_increment_rules: s.bid_increment_rules.filter((_, j) => j !== i) }))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
        </div>
        <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={() => setV((s) => ({ ...s, bid_increment_rules: [...s.bid_increment_rules, { from: "", increment: "" }] }))}><Plus className="size-4" aria-hidden /> Add rule</Button>
        {errors.bid_increment_rules && <p role="alert" className="mt-2 text-sm text-danger">{errors.bid_increment_rules[0]}</p>}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Opening clock (seconds)" htmlFor="au-lot_timer_seconds" hint="0 turns the clock off"><Input type="number" min={0} {...t("lot_timer_seconds")} /></Field>
        <Field label="Clock after each bid (seconds)" htmlFor="au-bid_timer_seconds"><Input type="number" min={0} {...t("bid_timer_seconds")} /></Field>
      </div>
      <div className="flex flex-wrap gap-6">
        <Checkbox id="au-block" checked={v.block_bids_after_timer} onChange={(e) => setV((s) => ({ ...s, block_bids_after_timer: e.target.checked }))} label="Refuse bids after the clock runs out" />
        <Checkbox id="au-jump" checked={v.allow_jump_bids} onChange={(e) => setV((s) => ({ ...s, allow_jump_bids: e.target.checked }))} label="Allow jump bids above the next increment" />
      </div>
      <div className="flex justify-end border-t border-line pt-5"><Button type="submit" loading={busy}>Save auction rules</Button></div>
    </form>
  );
}

export function SecurityForm({ initial, enrolled }: { initial: { require_admin_mfa: boolean; admin_idle_timeout_minutes: string }; enrolled: boolean }) {
  const [v, setV] = useState(initial);
  const { errors, busy, save } = useSave(saveSecurity);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(v); }}>
      <Checkbox id="sec-mfa" checked={v.require_admin_mfa} onChange={(e) => setV((s) => ({ ...s, require_admin_mfa: e.target.checked }))}
        label="Require two-step verification for every administrator"
        description={enrolled ? "Administrators without an authenticator will be asked to set one up at their next sign-in." : "Set up two-step verification on your own account first."} />
      <Field label="Sign out after inactivity (minutes)" htmlFor="sec-idle" error={errors.admin_idle_timeout_minutes} className="max-w-xs">
        <Input id="sec-idle" type="number" min={5} max={720} value={v.admin_idle_timeout_minutes} onChange={(e) => setV((s) => ({ ...s, admin_idle_timeout_minutes: e.target.value }))} />
      </Field>
      <div className="flex justify-end border-t border-line pt-5"><Button type="submit" loading={busy}>Save security settings</Button></div>
    </form>
  );
}
