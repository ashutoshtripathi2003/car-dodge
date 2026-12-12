"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/confirm";
import { getBrowserClient } from "@/lib/supabase/client";
import { recordMfaChange } from "./actions";

interface Factor { id: string; friendly_name?: string; status: string; created_at: string }

export function MfaPanel({ required }: { required: boolean }) {
  const router = useRouter();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [enrolling, setEnrolling] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  async function load() {
    const { data } = await getBrowserClient().auth.mfa.listFactors();
    setFactors((data?.totp ?? []) as Factor[]);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads factors from Supabase Auth once on mount
    load();
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const supabase = getBrowserClient();
    // Clear abandoned, unverified attempts first.
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data: e, error: err } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (err || !e) return setError("Could not start set-up. Try again.");
    setEnrolling({ id: e.id, qr: e.totp.qr_code, secret: e.totp.secret });
  }

  async function verify(ev: React.FormEvent) {
    ev.preventDefault();
    if (!enrolling) return;
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code.");
    setBusy(true);
    const { error: err } = await getBrowserClient().auth.mfa.challengeAndVerify({ factorId: enrolling.id, code });
    setBusy(false);
    if (err) return setError("That code is not valid. Check your device clock and try the current code.");
    await recordMfaChange("enrolled");
    toast.success("Two-step verification is on.");
    setEnrolling(null);
    setCode("");
    await load();
    router.refresh();
  }

  async function remove(id: string) {
    const { error: err } = await getBrowserClient().auth.mfa.unenroll({ factorId: id });
    if (err) return toast.error("Could not remove the authenticator. Sign in again and retry.");
    await recordMfaChange("removed");
    toast.success("Authenticator removed.");
    await load();
    router.refresh();
  }

  const verified = factors?.filter((f) => f.status === "verified") ?? [];
  return (
    <div className="mt-5">
      {factors === null ? (
        <p className="text-sm text-steel">Checking…</p>
      ) : verified.length > 0 ? (
        <ul className="space-y-2">
          {verified.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-lg border border-line px-4 py-3 text-sm">
              <CheckCircle2 className="size-4 text-success" aria-hidden />
              <span className="flex-1">{f.friendly_name || "Authenticator app"}</span>
              {!required && (
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(f.id)}>Remove</Button>
              )}
            </li>
          ))}
        </ul>
      ) : enrolling ? (
        <form onSubmit={verify} className="grid gap-5 sm:grid-cols-[200px_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrolling.qr} alt="QR code for your authenticator app" className="size-48 rounded-lg bg-white p-2" />
          <div className="space-y-4">
            <p className="text-sm text-mist">Scan the code with your app, or enter this key manually:</p>
            <code className="block break-all rounded-lg bg-ink px-3 py-2 text-sm text-gold-light">{enrolling.secret}</code>
            <Field label="Code from the app" htmlFor="mfa-code" error={error ?? undefined}>
              <Input id="mfa-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="max-w-40 tabular" />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" loading={busy}>Turn on</Button>
              <Button type="button" variant="ghost" onClick={() => setEnrolling(null)}>Cancel</Button>
            </div>
          </div>
        </form>
      ) : (
        <>
          <Button onClick={start} loading={busy}>Set up an authenticator</Button>
          {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
        </>
      )}
      <ConfirmDialog
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        title="Remove this authenticator?"
        description="Your account will be protected by your password only."
        confirmLabel="Remove authenticator"
        tone="danger"
        onConfirm={async () => {
          if (confirmRemove) await remove(confirmRemove);
          setConfirmRemove(null);
        }}
      />
    </div>
  );
}
