"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditAs, clientIp, rateLimit } from "@/lib/request";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { getSiteSettings, registrationIsOpen } from "@/lib/public-data";
import { fieldErrors, registrationSchema, statusLookupSchema, UPLOAD_RULES, type UploadKind } from "@/lib/validation";

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const uploadRequest = z.object({
  submission_token: z.uuid(),
  kind: z.enum(["photo", "action_photo", "document"]),
  mime_type: z.string(),
  size_bytes: z.number().int().positive(),
});

/**
 * Issue a one-time signed upload URL for a registration file. Files go to a
 * private bucket under registrations/<submission token>/ and can only be read
 * back by authorised administrators.
 */
export async function requestUploadUrl(
  input: z.input<typeof uploadRequest>,
): Promise<ActionResult<{ bucket: string; path: string; token: string }>> {
  const parsed = uploadRequest.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That file could not be prepared for upload." };
  const { submission_token, kind, mime_type, size_bytes } = parsed.data;
  const rule = UPLOAD_RULES[kind as UploadKind];
  if (!(rule.mimes as readonly string[]).includes(mime_type)) {
    return { ok: false, error: kind === "document" ? "Upload a PDF, JPG, PNG or WebP file." : "Upload a JPG, PNG or WebP image." };
  }
  if (size_bytes > rule.maxBytes) return { ok: false, error: `Files must be smaller than ${rule.maxBytes / 1024 / 1024} MB.` };

  if (!registrationIsOpen(await getSiteSettings())) return { ok: false, error: "Registrations are closed." };

  const ip = await clientIp();
  if (!(await rateLimit("reg-upload", ip, 40, 3600))) {
    return { ok: false, error: "Too many uploads from this connection. Wait an hour and try again." };
  }

  const path = `registrations/${submission_token}/${kind}-${randomUUID()}.${EXT[mime_type]}`;
  const { data, error } = await createAdminClient().storage.from(rule.bucket).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: "Uploads are unavailable right now. Try again in a few minutes." };
  return { ok: true, data: { bucket: rule.bucket, path: data.path ?? path, token: data.token } };
}

function sniff(bytes: Uint8Array): string | null {
  const hex = (n: number) => Array.from(bytes.slice(0, n), (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex(3) === "ffd8ff") return "image/jpeg";
  if (hex(8) === "89504e470d0a1a0a") return "image/png";
  if (hex(4) === "52494646" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP") return "image/webp";
  if (new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  return null;
}

/** Confirm an uploaded object exists, belongs to this submission and really is the declared type. */
async function verifyUpload(bucket: string, path: string, token: string, kind: string, allowed: readonly string[], maxBytes: number) {
  const prefix = `registrations/${token}/${kind}-`;
  if (!path.startsWith(prefix) || path.includes("..")) return null;
  const { data, error } = await createAdminClient().storage.from(bucket).download(path);
  if (error || !data) return null;
  const buf = new Uint8Array(await data.arrayBuffer());
  if (!buf.length || buf.length > maxBytes) return null;
  const type = sniff(buf);
  if (!type || !allowed.includes(type)) return null;
  return { size: buf.length, type };
}

export async function submitRegistration(
  input: unknown,
): Promise<ActionResult<{ registration_id: string; submitted_at: string }>> {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Some details need your attention.", fieldErrors: fieldErrors(parsed.error) };
  }
  const { submission_token: token, personal, cricket, uploads } = parsed.data;

  const ip = await clientIp();
  if (!(await rateLimit("reg-submit", ip, 8, 3600))) {
    return { ok: false, error: "Too many registrations from this connection. Wait an hour and try again." };
  }

  const photoRule = UPLOAD_RULES.photo;
  const photo = uploads.photo!;
  const photoCheck = await verifyUpload(photoRule.bucket, photo.path, token, "photo", photoRule.mimes, photoRule.maxBytes);
  if (!photoCheck) return { ok: false, error: "Your profile photo did not upload correctly. Upload it again.", fieldErrors: { "uploads.photo": ["Upload this photo again"] } };

  if (uploads.action_photo) {
    const ok = await verifyUpload(photoRule.bucket, uploads.action_photo.path, token, "action_photo", photoRule.mimes, photoRule.maxBytes);
    if (!ok) return { ok: false, error: "Your action photo did not upload correctly. Upload it again or remove it." };
  }
  const docRule = UPLOAD_RULES.document;
  const documents = [];
  for (const d of uploads.documents) {
    const ok = await verifyUpload(docRule.bucket, d.path, token, "document", docRule.mimes, docRule.maxBytes);
    if (!ok) return { ok: false, error: `“${d.file_name}” did not upload correctly. Upload it again or remove it.` };
    documents.push({ doc_type: d.doc_type, file_path: d.path, file_name: d.file_name, mime_type: ok.type, size_bytes: ok.size });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("submit_registration", {
    p: {
      submission_token: token,
      ...personal,
      ...cricket,
      experience_years: cricket.experience_years ?? null,
      photo_path: photo.path,
      action_photo_path: uploads.action_photo?.path ?? null,
      documents,
    },
  });
  if (error) return { ok: false, error: friendlyError(error) };

  const result = data as { player_id: string; registration_id: string; created_at: string; duplicate_submission: boolean };
  if (!result.duplicate_submission) {
    await auditAs(null, "registration.submitted", "player", result.player_id, { registration_id: result.registration_id, ip });
  }
  return { ok: true, data: { registration_id: result.registration_id, submitted_at: result.created_at } };
}

export interface StatusResult {
  registration_id: string;
  full_name: string;
  playing_role: string;
  status: string;
  status_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  auction_eligible: boolean;
}

export async function lookupStatus(
  _prev: ActionResult<StatusResult> | null,
  form: FormData,
): Promise<ActionResult<StatusResult>> {
  const parsed = statusLookupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "Check the highlighted details.", fieldErrors: fieldErrors(parsed.error) };

  const ip = await clientIp();
  if (!(await rateLimit("reg-status", ip, 10, 900))) {
    return { ok: false, error: "Too many attempts. Wait 15 minutes and try again." };
  }
  const { data, error } = await createAdminClient().rpc("check_registration_status", {
    p_registration_id: parsed.data.registration_id,
    p_mobile: parsed.data.mobile,
    p_dob: parsed.data.date_of_birth,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data) {
    return { ok: false, error: "We couldn't find a registration with those details. Check your Registration ID, mobile number and date of birth." };
  }
  return { ok: true, data: data as StatusResult };
}
