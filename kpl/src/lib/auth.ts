import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AdminProfile, Permission } from "@/lib/types";

export interface AdminContext {
  userId: string;
  email: string;
  profile: AdminProfile;
  permissions: Permission[];
  /** The session must complete a TOTP challenge before admin access. */
  needsMfa: boolean;
  mfaEnrolled: boolean;
  mfaRequired: boolean;
  idleTimeoutMinutes: number;
}

/**
 * Resolve the signed-in administrator from the session cookie. Returns null
 * for visitors and for users without an active admin profile.
 * The database enforces the same rules through RLS; this is for routing/UI.
 */
export const getAdminContext = cache(async (): Promise<AdminContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase.from("admin_profiles").select("*").eq("id", user.id).maybeSingle();
  if (!profile || !profile.is_active) return null;

  const [{ data: aal }, { data: platform }, { data: perms }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.from("platform_settings").select("require_admin_mfa, admin_idle_timeout_minutes").maybeSingle(),
    supabase.rpc("my_permissions"),
  ]);

  const mfaEnrolled = aal?.nextLevel === "aal2";
  const mfaRequired = Boolean(platform?.require_admin_mfa);
  const needsMfa = aal?.currentLevel !== "aal2" && (mfaEnrolled || mfaRequired);

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile: profile as AdminProfile,
    permissions: (perms ?? []) as Permission[],
    needsMfa,
    mfaEnrolled,
    mfaRequired,
    idleTimeoutMinutes: platform?.admin_idle_timeout_minutes ?? 30,
  };
});

/**
 * Lenient guard for the account security page: signed in with an active admin
 * profile, and past the MFA challenge if a factor is enrolled. It lets an
 * administrator reach the page to enrol MFA or change a temporary password.
 */
export async function requireAdminSession() {
  const ctx = await getAdminContext();
  if (!ctx) redirect("/admin/login");
  if (ctx.needsMfa && ctx.mfaEnrolled) redirect("/admin/login/verify");
  return ctx;
}

/** Guard for admin pages. Redirects instead of rendering anything private. */
export async function requireAdmin(permission?: Permission | Permission[]) {
  const ctx = await getAdminContext();
  if (!ctx) redirect("/admin/login");
  if (ctx.needsMfa) redirect(ctx.mfaEnrolled ? "/admin/login/verify" : "/admin/account/security?enroll=required");
  if (ctx.profile.must_change_password) redirect("/admin/account/security?change=required");
  if (permission) {
    const list = Array.isArray(permission) ? permission : [permission];
    if (!list.some((p) => ctx.permissions.includes(p))) redirect("/admin?denied=1");
  }
  return ctx;
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
  }
}

/** Guard for server actions and route handlers: throws instead of redirecting. */
export async function assertPermission(permission: Permission | Permission[]) {
  const ctx = await getAdminContext();
  if (!ctx || ctx.needsMfa) throw new ForbiddenError("Your session has expired. Sign in again.");
  if (ctx.profile.must_change_password) throw new ForbiddenError("Change your temporary password before continuing.");
  const list = Array.isArray(permission) ? permission : [permission];
  if (!list.some((p) => ctx.permissions.includes(p))) throw new ForbiddenError();
  return ctx;
}

export function can(ctx: AdminContext | null, p: Permission) {
  return Boolean(ctx?.permissions.includes(p));
}
