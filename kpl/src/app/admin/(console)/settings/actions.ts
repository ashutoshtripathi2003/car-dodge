"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { auctionSettingsSchema, siteRegistrationSchema } from "@/lib/validation";
import { istLocalToIso } from "@/lib/format";
import { mediaPathPattern } from "@/lib/file-paths";

const opt = (max: number) => z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v), z.string().trim().max(max).nullable());
const mediaPath = z.string().regex(mediaPathPattern("site", "jpg|png|webp")).nullable();
const dateTime = z.preprocess((v) => (v ? istLocalToIso(String(v)) : null), z.string().nullable());

const websiteSchema = z.object({
  tournament_name: z.string().trim().min(2).max(120),
  short_name: z.string().trim().min(2).max(20),
  season: z.string().trim().min(2).max(20),
  tournament_starts_at: z.preprocess((v) => (v ? istLocalToIso(String(v)) : v), z.string().min(10, "Choose the start date")),
  hero_headline: z.string().trim().min(2).max(120),
  hero_subtext: z.string().trim().max(300),
  hero_image_path: mediaPath,
  logo_path: mediaPath,
  venue: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  contact_email: z.preprocess((v) => (v === "" ? null : v), z.email("Enter a valid email").nullable()),
  contact_phone: opt(30),
  contact_address: opt(300),
  social_links: z.partialRecord(z.enum(["instagram", "facebook", "youtube", "x", "whatsapp"]), z.string()).transform((o) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]))).refine(
    (o) => Object.values(o).every((v) => /^https:\/\//.test(v)), "Social links must start with https://"),
  auction_date: dateTime,
  auction_venue: opt(120),
});

const rulesSchema = z.object({
  registration_open: z.boolean(),
  registration_deadline: dateTime,
  registration_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/, "2 to 10 letters or digits"),
  publish_auction_results: z.boolean(),
  show_auction_prices: z.boolean(),
  overs_per_innings: z.coerce.number().int().min(1).max(50),
  points_for_win: z.coerce.number().int().min(0).max(10),
  points_for_tie: z.coerce.number().int().min(0).max(10),
  points_for_no_result: z.coerce.number().int().min(0).max(10),
  payment_qr_path: mediaPath,
}).and(siteRegistrationSchema).transform((v) => ({ ...v, upi_id: v.upi_id || null, upi_payee_name: v.upi_payee_name ?? null }));

const securitySchema = z.object({
  require_admin_mfa: z.boolean(),
  admin_idle_timeout_minutes: z.coerce.number().int().min(5).max(720),
});

export async function saveWebsite(input: unknown) {
  return adminAction(["manage_content", "manage_settings"], async ({ supabase }) => {
    must(await supabase.from("site_settings").update(websiteSchema.parse(input)).eq("id", true).select("id").single());
    return { ok: true as const, message: "Website settings saved." };
  }, { revalidate: ["/", "/admin/settings"] });
}

export async function saveRules(input: unknown) {
  return adminAction("manage_settings", async ({ supabase }) => {
    const d = rulesSchema.parse(input);
    const { count } = await supabase.from("teams").select("id", { count: "exact", head: true }).eq("is_active", true);
    if ((count ?? 0) > d.max_teams) {
      return { ok: false as const, error: `${count} teams are active. Deactivate some teams before lowering the limit to ${d.max_teams}.`, fieldErrors: { max_teams: `${count} teams are active` } };
    }
    must(await supabase.from("site_settings").update(d).eq("id", true).select("id").single());
    return { ok: true as const, message: "Registration and tournament rules saved." };
  }, { revalidate: ["/", "/register", "/admin/settings"] });
}

export async function saveAuctionSettings(input: unknown) {
  return adminAction("manage_settings", async ({ supabase }) => {
    const d = auctionSettingsSchema.parse(input);
    must(await supabase.from("auction_settings").update({ ...d, bid_increment_rules: [...d.bid_increment_rules].sort((a, b) => a.from - b.from) }).eq("id", true).select("id").single());
    return { ok: true as const, message: "Auction rules saved. They apply to the next bid." };
  }, { revalidate: ["/", "/admin/settings"] });
}

export async function saveSecurity(input: unknown) {
  return adminAction("manage_settings", async ({ supabase, ctx }) => {
    const d = securitySchema.parse(input);
    if (d.require_admin_mfa && !ctx.mfaEnrolled) {
      return { ok: false as const, error: "Turn on two-step verification for your own account before requiring it for everyone." };
    }
    must(await supabase.from("platform_settings").update(d).eq("id", true).select("id").single());
    return { ok: true as const, message: "Security settings saved." };
  }, { revalidate: ["/admin/settings"] });
}

const soundPath = z.string().regex(mediaPathPattern("sounds", "mp3|m4a|aac|ogg|wav|webm"));
const displaySoundsSchema = z.object({
  music: soundPath, truck: soundPath, horn: soundPath, stamp: soundPath, shutter_up: soundPath, shutter_down: soundPath,
}).partial().strict();

export async function saveDisplaySounds(input: unknown) {
  return adminAction("manage_settings", async ({ supabase }) => {
    const sounds = displaySoundsSchema.parse(input);
    must(await supabase.from("auction_settings").update({ display_sounds: sounds }).eq("id", true).select("id").single());
    return { ok: true as const, message: "Big screen sounds saved. Reload the big screen to use them." };
  }, { revalidate: ["/admin/settings"] });
}
