import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/auth";
import { LoginForm } from "./login-form";

const NOTICES: Record<string, string> = {
  idle: "You were signed out after a period of inactivity.",
  signed_out: "You have signed out.",
  expired: "Your session has ended. Sign in again.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const { next, reason } = await searchParams;
  const ctx = await getAdminContext();
  if (ctx && !ctx.needsMfa) redirect("/admin");
  if (ctx?.needsMfa && ctx.mfaEnrolled) redirect("/admin/login/verify");
  return (
    <>
      <h1 className="font-display text-5xl font-extrabold">Sign in</h1>
      <p className="mt-2 text-sm text-steel">For KPL organising committee members only. Accounts are created by a Super Admin.</p>
      {reason && NOTICES[reason] && <p role="status" className="mt-6 rounded-lg border border-line bg-night/60 px-4 py-3 text-sm text-mist">{NOTICES[reason]}</p>}
      <LoginForm next={next} />
    </>
  );
}
