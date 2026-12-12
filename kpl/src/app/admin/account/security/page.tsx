import Link from "next/link";
import { requireAdminSession } from "@/lib/auth";
import { label } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import { buttonClass } from "@/components/ui/button";
import { PasswordForm } from "./password-form";
import { MfaPanel } from "./mfa-panel";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ enroll?: string; change?: string }> }) {
  const ctx = await requireAdminSession();
  const { enroll, change } = await searchParams;
  const mustChange = ctx.profile.must_change_password;
  const mustEnrol = ctx.mfaRequired && !ctx.mfaEnrolled;
  const blocked = mustChange || mustEnrol;
  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-display text-5xl font-extrabold">Account security</h1>
        <p className="mt-2 text-sm text-steel">
          {ctx.profile.full_name}, {label(ctx.profile.role)}, {ctx.email}
        </p>
        {ctx.profile.last_login_at && <p className="text-sm text-steel">Last sign-in {formatDateTime(ctx.profile.last_login_at)}</p>}
      </div>
      {(enroll || change || blocked) && blocked && (
        <div role="alert" className="rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm text-gold-light">
          {mustChange && <p>Your account uses a temporary password. Choose a new password to continue.</p>}
          {mustEnrol && <p>Two-step verification is required for all administrators. Set it up below to continue.</p>}
        </div>
      )}
      <section className="rounded-2xl border border-line bg-night/60 p-6">
        <h2 className="text-lg font-semibold">Password</h2>
        <p className="mt-1 text-sm text-steel">At least 12 characters, with upper and lowercase letters and a digit.</p>
        <PasswordForm />
      </section>
      <section className="rounded-2xl border border-line bg-night/60 p-6">
        <h2 className="text-lg font-semibold">Two-step verification</h2>
        <p className="mt-1 text-sm text-steel">Use an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</p>
        <MfaPanel required={ctx.mfaRequired} />
      </section>
      {!blocked && (
        <Link href="/admin" className={buttonClass("outline")}>Back to the dashboard</Link>
      )}
    </div>
  );
}
