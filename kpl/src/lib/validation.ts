import { z } from "zod";
import {
  ANNOUNCEMENT_CATEGORIES, BATTING_STYLES, BOWLING_STYLES, DOCUMENT_TYPES, FIXTURE_STATUSES, GENDERS, PLAYING_ROLES,
  REGISTRATION_STATUSES, RESULT_TYPES, SKILL_LEVELS, SPONSOR_TIERS, ADMIN_ROLES,
} from "./labels";

export function normalizeMobile(input: string) {
  let d = (input ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

const trimmed = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), trimmed(max).optional());

export const mobileField = z
  .string({ error: "Enter your mobile number" })
  .transform(normalizeMobile)
  .refine((v) => /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit mobile number");

const optionalMobile = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  mobileField.optional(),
);

export const dobField = z
  .string({ error: "Enter your date of birth" })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d < new Date() && d.getUTCFullYear() > 1930;
  }, "Enter a valid date of birth");

export const personalSchema = z.object({
  full_name: z
    .string({ error: "Enter your full name" })
    .trim()
    .min(2, "Enter your full name")
    .max(120, "Keep your name under 120 characters")
    .regex(/^[\p{L}][\p{L} .'-]*$/u, "Use letters, spaces, dots and hyphens only"),
  date_of_birth: dobField,
  gender: z.preprocess((v) => (v === "" ? undefined : v), z.enum(GENDERS).optional()),
  mobile: mobileField,
  whatsapp: optionalMobile,
  email: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.email("Enter a valid email address").max(160).optional(),
  ),
  city: z.string({ error: "Enter your city" }).trim().min(2, "Enter your city").max(80),
  address: optionalText(500),
});

export const cricketSchema = z.object({
  playing_role: z.enum(PLAYING_ROLES, { error: "Choose your playing role" }),
  batting_style: z.enum(BATTING_STYLES, { error: "Choose your batting style" }),
  bowling_style: z.enum(BOWLING_STYLES, { error: "Choose your bowling style" }),
  experience_years: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().int("Use whole years").min(0).max(60, "Enter a realistic number of years").optional(),
  ),
  experience_summary: optionalText(2000),
  previous_tournaments: optionalText(2000),
  achievements: optionalText(2000),
  preferred_position: optionalText(120),
  skill_level: z.enum(SKILL_LEVELS, { error: "Choose your skill level" }),
});

export const uploadedFileSchema = z.object({
  path: z.string().min(10).max(300),
  file_name: z.string().min(1).max(200),
  mime_type: z.string().max(100),
  size_bytes: z.number().int().positive(),
});

export const documentSchema = uploadedFileSchema.extend({ doc_type: z.enum(DOCUMENT_TYPES) });

export const uploadsSchema = z.object({
  photo: uploadedFileSchema.nullable().refine((v) => v !== null, "Upload a recent profile photograph"),
  action_photo: uploadedFileSchema.nullable().optional(),
  documents: z.array(documentSchema).max(5, "Upload at most 5 documents").default([]),
});

export const consentSchema = z.object({
  declaration_accurate: z.literal(true, { error: "Confirm that your information is accurate" }),
  consent_rules: z.literal(true, { error: "Agree to the tournament rules" }),
  consent_data: z.literal(true, { error: "Allow KPL to process your registration data" }),
});

export const registrationSchema = z.object({
  submission_token: z.uuid(),
  personal: personalSchema,
  cricket: cricketSchema,
  uploads: uploadsSchema,
  consent: consentSchema,
});
export type RegistrationInput = z.input<typeof registrationSchema>;

export const UPLOAD_RULES = {
  photo: { bucket: "player-photos", maxBytes: 5 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp"] },
  action_photo: { bucket: "player-photos", maxBytes: 5 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp"] },
  document: {
    bucket: "player-documents",
    maxBytes: 10 * 1024 * 1024,
    mimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
  },
} as const;
export type UploadKind = keyof typeof UPLOAD_RULES;

export const statusLookupSchema = z.object({
  registration_id: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}-\d{3,6}$/, "Enter your Registration ID, for example KPL27-0001"),
  mobile: mobileField,
  date_of_birth: dobField,
});

// ---------------------------------------------------------------------------
// Admin forms
// ---------------------------------------------------------------------------
export const adminPlayerSchema = personalSchema.merge(cricketSchema).extend({
  status: z.enum(REGISTRATION_STATUSES).default("approved"),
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
