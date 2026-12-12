"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { getBrowserClient } from "@/lib/supabase/client";
import { recordMfaVerified, signOut } from "../../actions";

export function VerifyForm({ next }: { next: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code.");
    setBusy(true);
    setError(null);
    const supabase = getBrowserClient();
    const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp.find((f: { id: string; status: string }) => f.status === "verified");
    if (fErr || !factor) {
      setBusy(false);
      return setError("No authenticator is set up for this account. Ask a Super Admin for help.");
    }
    const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (vErr) {
      setBusy(false);
      setCode("");
      return setError("That code is not valid. Codes change every 30 seconds; try the current one.");
    }
    await recordMfaVerified();
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={verify} className="mt-8 space-y-5">
      <Field label="Verification code" htmlFor="code" error={error ?? undefined}>
        <Input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          className="text-center font-display text-3xl tracking-[0.5em] tabular"
          aria-invalid={Boolean(error) || undefined}
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={busy}>
        Verify
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={() => signOut()}>
        Use a different account
      </Button>
    </form>
  );
}
