"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES } from "@/lib/labels";

const tempPassword = () => `${randomBytes(12).toString("base64url")}Aa1`;
const id = z.uuid();

const createSchema = z.object({
  full_name: z.string().trim().min(2, "Enter their full name").max(120),
  email: z.email("Enter a valid email").trim().toLowerCase(),
  role: z.enum(ADMIN_ROLES),
});

/**
 * Administrators are only ever created here, by a Super Admin. Public sign-up
 * is disabled in Supabase Auth, so this is the only way in besides the
 * command-line bootstrap.
 */
export async function createAdmin(input: unknown) {
  return adminAction<{ password: string }>("manage_admins", async ({ ctx, audit }) => {
    const d = createSchema.parse(input);
    const service = createAdminClient();
    const { data: existing } = await service.from("admin_profiles").select("id").ilike("email", d.email).maybeSingle();
    if (existing) return { ok: false as const, error: "An administrator with this email already exists.", fieldErrors: { email: ["Already an administrator"] } };

    const password = tempPassword();
    const { data: created, error } = await service.auth.admin.createUser({ email: d.email, password, email_confirm: true, user_metadata: { full_name: d.full_name } });
    if (error || !created.user) {
      const taken = /already|exists|registered/i.test(error?.message ?? "");
      return { ok: false as const, error: taken ? "This email already has an account. Use a different email." : "The account could not be created. Try again." };
    }
    const { error: pErr } = await service.from("admin_profiles").insert({
      id: created.user.id, email: d.email, full_name: d.full_name, role: d.role, is_active: true, must_change_password: true, created_by: ctx.userId,
    });
    if (pErr) {
      await service.auth.admin.deleteUser(created.user.id);
      throw pErr;
    }
    await audit("admin.created", "admin_profiles", created.user.id, { email: d.email, role: d.role });
    return { ok: true as const, data: { password }, message: `${d.full_name} can now sign in.` };
  }, { revalidate: ["/admin/users"] });
}

const updateSchema = z.object({ id, full_name: z.string().trim().min(2).max(120), role: z.enum(ADMIN_ROLES) });

export async function updateAdmin(input: unknown) {
  return adminAction("manage_admins", async ({ supabase }) => {
    const d = updateSchema.parse(input);
    // RLS and the guard trigger refuse self-promotion and removing the last Super Admin.
    must(await supabase.from("admin_profiles").update({ full_name: d.full_name, role: d.role }).eq("id", d.id).select("id").single());
    return { ok: true as const, message: "Administrator updated." };
  }, { revalidate: ["/admin/users"] });
}

export async function setAdminActive(adminId: string, active: boolean) {
  return adminAction("manage_admins", async ({ ctx, supabase, audit }) => {
    const target = id.parse(adminId);
    if (target === ctx.userId) return { ok: false as const, error: "You cannot deactivate your own account." };
    must(await supabase.from("admin_profiles").update({ is_active: active }).eq("id", target).select("id").single());
    // Block the account in Auth too, which also stops its refresh tokens.
    const { error } = await createAdminClient().auth.admin.updateUserById(target, { ban_duration: active ? "none" : "876000h" });
    if (error) console.error("ban update failed", error);
    await audit(active ? "admin.reactivated" : "admin.deactivated", "admin_profiles", target);
    return { ok: true as const, message: active ? "Access restored." : "Access removed. They are signed out at their next request." };
  }, { revalidate: ["/admin/users"] });
}

export async function resetAdminPassword(adminId: string) {
  return adminAction<{ password: string }>("manage_admins", async ({ ctx, supabase, audit }) => {
    const target = id.parse(adminId);
    if (target === ctx.userId) return { ok: false as const, error: "Change your own password from Account security." };
    must(await supabase.from("admin_profiles").update({ must_change_password: true }).eq("id", target).select("id").single());
    const password = tempPassword();
    const { error } = await createAdminClient().auth.admin.updateUserById(target, { password });
    if (error) throw error;
    await audit("admin.password_reset", "admin_profiles", target);
    return { ok: true as const, data: { password }, message: "Temporary password created." };
  }, { revalidate: ["/admin/users"] });
}

export async function removeAdminMfa(adminId: string) {
  return adminAction("manage_admins", async ({ ctx, audit }) => {
    const target = id.parse(adminId);
    if (target === ctx.userId) return { ok: false as const, error: "Manage your own authenticator from Account security." };
    const service = createAdminClient();
    const { data, error } = await service.auth.admin.mfa.listFactors({ userId: target });
    if (error) throw error;
    for (const f of data.factors) await service.auth.admin.mfa.deleteFactor({ userId: target, id: f.id });
    await audit("admin.mfa_reset", "admin_profiles", target, { removed: data.factors.length });
    return { ok: true as const, message: "Authenticator removed. They can set up a new one at their next sign-in." };
  }, { revalidate: ["/admin/users"] });
}

export async function deleteAdmin(adminId: string) {
  return adminAction("manage_admins", async ({ ctx, supabase, audit }) => {
    const target = id.parse(adminId);
    if (target === ctx.userId) return { ok: false as const, error: "You cannot delete your own account." };
    // Delete the profile with the caller's session so RLS and the last-Super-Admin guard apply.
    const row = must(await supabase.from("admin_profiles").delete().eq("id", target).select("email").single());
    await createAdminClient().auth.admin.deleteUser(target);
    await audit("admin.deleted", "admin_profiles", target, { email: row?.email });
    return { ok: true as const, message: "Administrator removed." };
  }, { revalidate: ["/admin/users"] });
}
