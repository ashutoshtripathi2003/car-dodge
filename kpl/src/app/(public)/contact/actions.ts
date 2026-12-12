"use server";
import { contactSchema, fieldErrors } from "@/lib/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/request";
import type { ActionResult } from "@/lib/errors";

export async function sendContactMessage(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  // Honeypot: bots fill every field.
  if (form.get("website")) return { ok: true, message: "Message sent." };
  const parsed = contactSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const ip = await clientIp();
  if (!(await rateLimit("contact", ip, 5, 3600))) {
    return { ok: false, error: "Too many messages from your connection. Try again in an hour." };
  }
  const { error } = await createAdminClient().from("contact_messages").insert(parsed.data);
  if (error) return { ok: false, error: "Your message could not be sent. Try again shortly." };
  return { ok: true, message: "Message sent. The organising committee will get back to you." };
}
