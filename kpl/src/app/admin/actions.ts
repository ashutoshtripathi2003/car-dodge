"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditAs, clientIp, rateLimit } from "@/lib/request";
import type { ActionResult } from "@/lib/errors";

const signInSchema = z.object({
  email: z.email("Enter your email address").transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1, "Enter your password").max(200),
  next: z.string().optional(),
});

function safeNext(next: string | undefined) {
  return next && next.startsWith("/admin") && !next.startsWith("//") && !next.includes("\\") ? next : "/admin";
}

const GENERIC = "That email and password combination is not recognised.";

export async function signIn(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "Enter your email address and password." };
  const { email, password } = parsed.data;
  const ip = await clientIp();

  const [ipOk, emailOk] = await Promise.all([
    rateLimit("admin-login-ip", ip, 20, 900),
    rateLimit("admin-login-email", email, 6, 900),
  ]);
  if (!ipOk || !emailOk) {
    await auditAs(null, "auth.login_throttled", "admin", null, { email, ip });
    return { ok: false, error: "Too many sign-in attempts. Wait 15 minutes and try again." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await auditAs(null, "auth.login_failed", "admin", null, { email, ip });
    return { ok: false, error: GENERIC };
  }

  // Only active administrator accounts may use the Control Centre.
  const service = createAdminClient();
  const { data: profile } = await service.from("admin_profiles").select("id, is_active, must_change_password").eq("id", data.user.id).maybeSingle();
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    await auditAs(data.user.id, "auth.login_denied", "admin", data.user.id, { email, ip, reason: profile ? "inactive" : "not_admin" });
    return { ok: false, error: GENERIC };
  }
  await service.from("admin_profiles").update({ last_login_at: new Date().toISOString() }).eq("id", profile.id);
  await auditAs(profile.id, "auth.login", "admin", profile.id, { ip });

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const next = safeNext(parsed.data.next);
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect(`/admin/login/verify?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function signOut(reason?: "idle") {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await auditAs(user.id, reason === "idle" ? "auth.logout_idle" : "auth.logout", "admin", user.id, {});
  await supabase.auth.signOut();
  redirect(reason === "idle" ? "/admin/login?reason=idle" : "/admin/login?reason=signed_out");
}

/** Called after a successful MFA challenge in the browser, for the audit trail. */
export async function recordMfaVerified() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await auditAs(user.id, "auth.mfa_verified", "admin", user.id, { ip: await clientIp() });
}
