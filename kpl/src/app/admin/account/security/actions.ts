"use server";

import { createClient as createAnon } from "@supabase/supabase-js";
import { z } from "zod";
import { getAdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditAs, clientIp, rateLimit } from "@/lib/request";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { fieldErrors, passwordSchema } from "@/lib/validation";

const schema = z
  .object({ current: z.string().min(1, "Enter your current password"), password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match" })
  .refine((v) => v.password !== v.current, { path: ["password"], message: "Choose a password you have not used here before" });

export async function changePassword(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx || (ctx.needsMfa && ctx.mfaEnrolled)) return { ok: false, error: "Your session has expired. Sign in again." };
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  if (!(await rateLimit("pw-change", ctx.userId, 5, 900))) return { ok: false, error: "Too many attempts. Wait 15 minutes." };

  // Confirm the current password without touching this session's cookies.
  const probe = createAnon(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: authErr } = await probe.auth.signInWithPassword({ email: ctx.email, password: parsed.data.current });
  if (authErr) return { ok: false, error: "Your current password is not correct.", fieldErrors: { current: ["Your current password is not correct"] } };
  await probe.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: friendlyError(error) };
  await createAdminClient().from("admin_profiles").update({ must_change_password: false }).eq("id", ctx.userId);
  await auditAs(ctx.userId, "auth.password_changed", "admin", ctx.userId, { ip: await clientIp() });
  return { ok: true, message: "Password updated." };
}

export async function recordMfaChange(kind: "enrolled" | "removed"): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return { ok: false, error: "Sign in again." };
  await auditAs(ctx.userId, kind === "enrolled" ? "auth.mfa_enrolled" : "auth.mfa_removed", "admin", ctx.userId, { ip: await clientIp() });
  return { ok: true };
}
