import { z } from "zod";
import {
  ANNOUNCEMENT_CATEGORIES, DOCUMENT_TYPES, FIXTURE_STATUSES, PLAYING_ROLES,
  REGISTRATION_STATUSES, RESULT_TYPES, SPONSOR_TIERS, ADMIN_ROLES, TSHIRT_SIZES, PAYMENT_STATUSES,
} from "./labels";

const trimmed = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), trimmed(max).optional());

const collapse = (v: string) => v.trim().replace(/\s+/g, " ");

export const nameField = z
  .string({ error: "Enter your full name" })
  .transform(collapse)
  .pipe(
    z
      .string()
      .min(2, "Enter your full name")
      .max(120, "Keep your name under 120 characters")
      .regex(/^[\p{L}][\p{L} .'-]*$/u, "Use letters, spaces, dots and hyphens only"),
  );

export const flatField = z
  .string({ error: "Enter your flat number" })
  .transform((v) => collapse(v).toUpperCase())
  .pipe(
    z
      .string()
      .min(1, "Enter your flat number")
      .max(20, "Keep the flat number under 20 characters")
      .regex(/^[A-Z0-9][A-Z0-9 /.-]*$/, "Use letters, digits and - or /, for example B-1203"),
  );

export const jerseyNameField = z
  .string({ error: "Enter the name to print on your jersey" })
  .transform((v) => collapse(v).toUpperCase())
  .pipe(
    z
      .string()
      .min(1, "Enter the name to print on your jersey")
      .max(15, "Keep it to 15 characters or fewer")
      .regex(/^[A-Z0-9][A-Z0-9 .'-]*$/, "Use English letters, numbers, spaces, dots and hyphens only"),
  );

/**
 * An Indian mobile number, stored as 10 digits. Accepts spaces, dashes, a
 * leading +91 or 91, or a leading 0, as people usually type them.
 */
export const mobileField = z
  .string({ error: "Enter your mobile number" })
  .transform((v) => {
    const d = v.replace(/\D/g, "");
    if (d.length === 12 && d.startsWith("91")) return d.slice(2);
    if (d.length === 11 && d.startsWith("0")) return d.slice(1);
    return d;
  })
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"));

/** The 12-digit UPI reference number (UTR / UPI Ref No.) shown in every UPI app after paying. */
export const utrField = z
  .string({ error: "Enter the 12-digit UPI reference number" })
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{12}$/, "Enter the 12-digit UPI reference number (digits only)"));

/** Roles a player picks when registering. Wicketkeeper stays an admin-only label. */
export const REGISTRATION_ROLES = ["batsman", "bowler", "all_rounder"] as const;
export const registrationRoleField = z.enum(REGISTRATION_ROLES, { error: "Choose your playing role" });

export const tshirtSizeField = z.enum(TSHIRT_SIZES, { error: "Choose your T-shirt size" });

export const uploadedFileSchema = z.object({
  path: z.string().min(10).max(300),
  file_name: z.string().min(1).max(200),
  mime_type: z.string().max(100),
  size_bytes: z.number().int().positive(),
});

export const documentSchema = uploadedFileSchema.extend({ doc_type: z.enum(DOCUMENT_TYPES) });

/** The public registration form: exactly the details the league needs. */
export const registrationSchema = z.object({
  submission_token: z.uuid(),
  full_name: nameField,
  flat_number: flatField,
  mobile: mobileField,
  playing_role: registrationRoleField,
  jersey_name: jerseyNameField,
  tshirt_size: tshirtSizeField,
  photo: uploadedFileSchema.nullable().refine((v) => v !== null, "Upload a recent photo of yourself"),
  payment_utr: utrField,
  payment_proof: uploadedFileSchema.nullable().optional(),
  consent: z.literal(true, { error: "Tick this box to continue" }),
});
export type RegistrationInput = z.input<typeof registrationSchema>;

const MB = 1024 * 1024;
export const UPLOAD_RULES = {
  photo: { bucket: "player-photos", maxBytes: 10 * MB, mimes: ["image/jpeg", "image/png", "image/webp"] },
  payment_proof: { bucket: "player-documents", maxBytes: 10 * MB, mimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  document: { bucket: "player-documents", maxBytes: 10 * MB, mimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"] },
} as const;
export type UploadKind = keyof typeof UPLOAD_RULES;

export const statusLookupSchema = z.object({
  registration_id: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}-\d{3,6}$/, "Enter your Registration ID, for example KPL27-0001"),
  flat_number: flatField,
});

// ---------------------------------------------------------------------------
// Admin forms
// ---------------------------------------------------------------------------
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === "" || v == null ? null : v), z.enum(values).nullable());

/** Players added or edited by an administrator. Name and flat are required; the rest is optional. */
export const adminPlayerSchema = z.object({
  full_name: nameField,
  flat_number: flatField,
  mobile: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), mobileField.nullable()),
  jersey_name: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), jerseyNameField.nullable()),
  tshirt_size: optionalEnum(TSHIRT_SIZES),
  playing_role: optionalEnum(PLAYING_ROLES),
  payment_status: z.enum(PAYMENT_STATUSES).default("offline"),
  payment_utr: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), utrField.nullable()),
  status: z.enum(REGISTRATION_STATUSES).default("approved"),
});

export const siteRegistrationSchema = z.object({
  registration_fee: z.coerce.number({ error: "Enter the fee" }).int("Use a whole rupee amount").min(1, "The fee must be at least ₹1").max(100000),
  upi_id: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : v),
    z.string().regex(/^[A-Za-z0-9._-]{2,200}@[A-Za-z][A-Za-z0-9.-]{1,63}$/, "Enter a UPI ID like kplcommittee@okaxis").or(z.literal("")),
  ),
  upi_payee_name: optionalText(60),
  max_teams: z.coerce.number().int().min(2, "At least 2 teams").max(20),
});

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #F59E0B");
const money = z.coerce.number({ error: "Enter an amount" }).int("Use whole amounts").min(0, "Amount cannot be negative");

export const teamSchema = z.object({
  name: z.string().trim().min(2, "Enter the team name").max(80),
  short_name: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,5}$/, "2–5 letters or digits, e.g. KKR"),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, digits and hyphens"),
  primary_color: hexColor,
  secondary_color: hexColor,
  owner_name: optionalText(120),
  representative_name: optionalText(120),
  description: optionalText(2000),
  initial_purse: money,
  max_squad_size: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(50).nullable()),
  sort_order: z.coerce.number().int().default(0),
  is_active: z.coerce.boolean().default(true),
  logo_path: z.string().max(300).nullable().optional(),
  owner_phone: optionalText(20),
  owner_email: z.preprocess((v) => (v === "" ? undefined : v), z.email("Enter a valid email").optional()),
  representative_phone: optionalText(20),
  representative_email: z.preprocess((v) => (v === "" ? undefined : v), z.email("Enter a valid email").optional()),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(40),
  description: optionalText(300),
  base_price: money,
  max_per_team: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).nullable()),
  color: hexColor,
  sort_order: z.coerce.number().int().default(0),
});

export const auctionSettingsSchema = z
  .object({
    currency_symbol: z.string().trim().min(1).max(5),
    default_purse: money,
    min_squad_size: z.coerce.number().int().min(0).max(50),
    max_squad_size: z.coerce.number().int().min(1).max(50),
    default_base_price: money,
    bid_increment_rules: z
      .array(z.object({ from: money, increment: z.coerce.number().int().positive("Increment must be above zero") }))
      .min(1)
      .refine((r) => r.some((x) => x.from === 0), "Add a rule that starts from 0"),
    lot_timer_seconds: z.coerce.number().int().min(0).max(3600),
    bid_timer_seconds: z.coerce.number().int().min(0).max(3600),
    block_bids_after_timer: z.coerce.boolean(),
    allow_jump_bids: z.coerce.boolean(),
    reserve_per_open_slot: money,
  })
  .refine((v) => v.max_squad_size >= v.min_squad_size, {
    message: "Maximum squad size must be at least the minimum",
    path: ["max_squad_size"],
  });

export const announcementSchema = z.object({
  title: z.string().trim().min(3, "Enter a title").max(160),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, digits and hyphens"),
  category: z.enum(ANNOUNCEMENT_CATEGORIES),
  excerpt: optionalText(400),
  body: z.string().max(20000),
  cover_path: z.string().max(300).nullable().optional(),
  is_pinned: z.coerce.boolean(),
  is_published: z.coerce.boolean(),
});

export const fixtureSchema = z
  .object({
    match_number: z.coerce.number().int().positive("Enter the match number"),
    stage: z.string().trim().min(1).max(40),
    team_a_id: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable()),
    team_b_id: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable()),
    team_a_label: optionalText(60),
    team_b_label: optionalText(60),
    starts_at: z.string().min(10, "Choose date and time"),
    venue: z.string().trim().min(2, "Enter the venue").max(120),
    status: z.enum(FIXTURE_STATUSES),
    notes: optionalText(500),
  })
  .refine((v) => !v.team_a_id || v.team_a_id !== v.team_b_id, { message: "Choose two different teams", path: ["team_b_id"] });

const overs = z.preprocess(
  (v) => (v === "" || v == null ? null : Number(v)),
  z
    .number()
    .min(0)
    .max(50)
    .refine((o) => Math.round((o - Math.trunc(o)) * 10) < 6, "Overs like 19.4 (balls 0–5)")
    .nullable(),
);
const intOrNull = (max: number) => z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).max(max).nullable());

export const resultSchema = z
  .object({
    result_type: z.enum(RESULT_TYPES),
    winner_team_id: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable()),
    team_a_runs: intOrNull(1000),
    team_a_wickets: intOrNull(10),
    team_a_overs: overs,
    team_b_runs: intOrNull(1000),
    team_b_wickets: intOrNull(10),
    team_b_overs: overs,
    summary: optionalText(500),
    player_of_match_name: optionalText(120),
    highlights: optionalText(5000),
    highlights_url: z.preprocess((v) => (v === "" ? undefined : v), z.url("Enter a full link starting with https://").optional()),
  })
  .refine((v) => v.result_type !== "normal" || v.winner_team_id, { message: "Choose the winning team", path: ["winner_team_id"] });

export const sponsorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  tier: z.enum(SPONSOR_TIERS),
  website_url: z.preprocess((v) => (v === "" ? undefined : v), z.url("Enter a full link starting with https://").optional()),
  sort_order: z.coerce.number().int().default(0),
  is_active: z.coerce.boolean(),
  logo_path: z.string().max(300).nullable().optional(),
});

export const faqSchema = z.object({
  question: z.string().trim().min(3).max(300),
  answer: z.string().trim().min(1).max(3000),
  sort_order: z.coerce.number().int().default(0),
  is_published: z.coerce.boolean(),
});

export const albumSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, digits and hyphens"),
  category: z.string().trim().min(2).max(40),
  description: optionalText(1000),
  event_date: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()),
  is_published: z.coerce.boolean(),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  email: z.email("Enter a valid email address"),
  phone: optionalText(20),
  subject: z.string().trim().min(2, "Enter a subject").max(160),
  message: z.string().trim().min(5, "Write a short message").max(4000),
});

export const adminUserSchema = z.object({
  email: z.email("Enter a valid email address"),
  full_name: z.string().trim().min(2).max(120),
  role: z.enum(ADMIN_ROLES),
  password: z
    .string()
    .min(12, "Use at least 12 characters")
    .regex(/[A-Z]/, "Include an uppercase letter")
    .regex(/[a-z]/, "Include a lowercase letter")
    .regex(/\d/, "Include a digit"),
});

export const passwordSchema = adminUserSchema.shape.password;

export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
