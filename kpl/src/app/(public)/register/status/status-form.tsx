"use client";

import { useActionState, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { Field, Input } from "@/components/ui/field";
import { downloadAcknowledgement } from "@/lib/ack-pdf";
import { formatDateTime } from "@/lib/format";
import { label } from "@/lib/labels";
import { lookupStatus } from "../actions";

const NEXT_STEP: Record<string, string> = {
  submitted: "Your registration is in the queue. The committee will review it soon.",
  under_review: "The committee is reviewing your details and documents.",
  approved: "You're approved. Watch the news page for auction updates.",
  rejected: "Your registration was not accepted for this season.",
  incomplete: "Some details are missing. Contact the organisers to complete your registration.",
};

export function StatusForm({ tournament }: { tournament: string }) {
  const [state, action, pending] = useActionState(lookupStatus, null);
  // Controlled so the values survive React's automatic form reset after an action.
  const [v, setV] = useState({ registration_id: "", mobile: "", date_of_birth: "" });
  const bind = (k: keyof typeof v) => ({ name: k, id: k, value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value })) });
  const fe = state && !state.ok ? state.fieldErrors : undefined;
  const r = state?.ok ? state.data : undefined;

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,420px)_1fr]">
      <form action={action} className="space-y-5" noValidate>
        <Field label="Registration ID" htmlFor="registration_id" required error={fe?.registration_id} hint="Printed on your acknowledgement, for example KPL27-0001">
          <Input {...bind("registration_id")} autoComplete="off" autoCapitalize="characters" required aria-invalid={Boolean(fe?.registration_id) || undefined} />
        </Field>
        <Field label="Mobile number" htmlFor="mobile" required error={fe?.mobile}>
          <Input {...bind("mobile")} type="tel" inputMode="numeric" autoComplete="tel-national" required aria-invalid={Boolean(fe?.mobile) || undefined} />
        </Field>
        <Field label="Date of birth" htmlFor="date_of_birth" required error={fe?.date_of_birth}>
          <Input {...bind("date_of_birth")} type="date" required aria-invalid={Boolean(fe?.date_of_birth) || undefined} />
        </Field>
        {state && !state.ok && !fe && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        <Button type="submit" size="lg" loading={pending} className="w-full">
          Check status
        </Button>
        <p className="text-xs text-steel">We ask for all three details so nobody else can look up your registration.</p>
      </form>

      <div aria-live="polite">
        {r && (
          <section className="rounded-2xl border border-line bg-night/60 p-6 sm:p-8">
            <p className="text-sm text-steel">Registration {r.registration_id}</p>
            <h2 className="mt-1 font-display text-5xl font-extrabold">{r.full_name}</h2>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Badge tone={STATUS_TONE[r.status]}>{label(r.status)}</Badge>
              {r.auction_eligible && <Badge tone="gold">In the auction pool</Badge>}
              <span className="text-sm text-steel">{label(r.playing_role)}</span>
            </div>
            <p className="mt-5 text-mist">{NEXT_STEP[r.status]}</p>
            {r.status_reason && (
              <p className="mt-3 rounded-lg border border-line bg-ink/50 p-4 text-sm text-mist">
                <span className="font-semibold text-paper">Note from the committee: </span>
                {r.status_reason}
              </p>
            )}
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-steel">Submitted</dt>
                <dd>{formatDateTime(r.submitted_at)}</dd>
              </div>
              {r.reviewed_at && (
                <div>
                  <dt className="text-steel">Last reviewed</dt>
                  <dd>{formatDateTime(r.reviewed_at)}</dd>
                </div>
              )}
            </dl>
            <Button
              variant="outline"
              className="mt-6"
              onClick={() =>
                downloadAcknowledgement({
                  registration_id: r.registration_id,
                  full_name: r.full_name,
                  submitted_at: r.submitted_at,
                  playing_role: r.playing_role,
                  status: r.status,
                  tournament,
                })
              }
            >
              <Download className="size-4" aria-hidden /> Download acknowledgement
            </Button>
          </section>
        )}
      </div>
    </div>
  );
}
