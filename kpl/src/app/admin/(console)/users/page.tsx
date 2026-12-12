import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Panel } from "@/components/ui/misc";
import { AdminList, NewAdminButton } from "./client";

export const metadata: Metadata = { title: "Administrators" };

export default async function UsersPage() {
  const ctx = await requireAdmin("manage_admins");
  const supabase = await createClient();
  const { data: admins } = await supabase.from("admin_profiles").select("id, email, full_name, role, is_active, must_change_password, last_login_at, created_at").order("created_at");
  // Which administrators have an authenticator (read with the service role after the permission check).
  const service = createAdminClient();
  const mfa = new Set<string>();
  await Promise.all((admins ?? []).map(async (a) => {
    const { data } = await service.auth.admin.mfa.listFactors({ userId: a.id });
    if (data?.factors.some((f) => f.status === "verified")) mfa.add(a.id);
  }));
  return (
    <>
      <PageHeader title="Administrators" description="Only people added here can sign in to the console. There is no public sign-up." actions={<NewAdminButton />} />
      <Panel><AdminList me={ctx.userId} admins={(admins ?? []).map((a) => ({ ...a, mfa: mfa.has(a.id) }))} /></Panel>
    </>
  );
}
