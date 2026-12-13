import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { label } from "@/lib/labels";
import { AdminSidebar } from "@/components/admin/sidebar";
import { IdleTimeout } from "@/components/admin/idle-timeout";
import { navFor } from "@/components/admin/nav";
import { getLogoUrl } from "@/lib/public-data";

export const metadata: Metadata = {
  title: { default: "Control Centre", template: "%s · KPL Control Centre" },
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const [ctx, logoUrl] = await Promise.all([requireAdmin(), getLogoUrl()]);
  return (
    <div className="min-h-dvh bg-[#060913]">
      <AdminSidebar nav={navFor(ctx.permissions)} name={ctx.profile.full_name} roleLabel={label(ctx.profile.role)} logoUrl={logoUrl} />
      <IdleTimeout minutes={ctx.idleTimeoutMinutes} />
      <main id="main" className="lg:pl-64">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-8 sm:py-8">{children}</div>
      </main>
    </div>
  );
}
