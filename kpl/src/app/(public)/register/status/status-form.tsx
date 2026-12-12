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
  submitted: "Your registration is in the queue. The committee will check your payment and review it soon.",
  under_review: "The committee is reviewing your registration.",
  approved: "You're approved. Watch the news page for auction updates.",
  rejected: "Your registration was not accepted for this season.",
  incomplete: "Some details are missing. Contact the organisers to complete your registration.",
};

const PAYMENT_TEXT: Record<string, string> = {
  pending: "Payment being checked",
  verified: "Payment verified",
  offline: "Payment received",
  rejected: "Payment not found",
};
const PAYMENT_TONE: Record<string, "gold" | "success" | "danger" | "neutral"> = {
  pending: "neutral",
  verified: "success",
  offline: "success",
  rejected: "danger",
};

export function StatusForm({ tournament }: { tournament: string }) {
  const [state, action, pending] = useActionState(lookupStatus, null);
  // Controlled so the values survive React's automatic form reset after an action.
  const [v, setV] = useState({ registration_id: "", flat_number: "" });
  const bind = (k: keyof typeof v) => ({ name: k, id: k, value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value })) });
  const fe = state && !state.ok ? state.fieldErrors : undefined;
  const r = state?.ok ? state.data : undefined;

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,420px)_1fr]">
      <form action={action} className="space-y-5" noValidate>
        <Field label="Registration ID" htmlFor="registration_id" required error={fe?.registration_id} hint="Printed on your acknowledgement, for example KPL27-0001">
          <Input {...bind("registration_id")} autoComplete="off" autoCapitalize="characters" required aria-invalid={Boolean(fe?.registration_id) || undefined} />
        </Field>
        <Field label="Flat number" htmlFor="flat_number" required error={fe?.flat_number} hint="As you entered it when registering, for example B-1203">
          <Input {...bind("flat_number")} autoComplete="off" autoCapitalize="characters" required aria-invalid={Boolean(fe?.flat_number) || undefined} />
        </Field>
        {state && !state.ok && !fe && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        <Button type="submit" size="lg" loading={pending} className="w-full">
          Check status
        </Button>
        <p className="text-xs text-steel">We ask for both so nobody else can look up your registration.</p>
      </form>

      <div aria-live="polite">
        {r && (
          <section className="rounded-2xl border border-line bg-night/60 p-6 sm:p-8">
            <p className="text-sm text-steel">Registration {r.registration_id}</p>
            <h2 className="mt-1 font-display text-5xl font-extrabold">{r.full_name}</h2>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Badge tone={STATUS_TONE[r.status]}>{label(r.status)}</Badge>
              <Badge tone={PAYMENT_TONE[r.payment_status] ?? "neutral"}>{PAYMENT_TEXT[r.payment_status] ?? label(r.payment_status)}</Badge>
              {r.auction_eligible && <Badge tone="gold">In the auction pool</Badge>}
            </div>
            <p className="mt-5 text-mist">{NEXT_STEP[r.status]}</p>
            {r.payment_status === "rejected" && (
              <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm text-mist">
                <span className="font-semibold text-paper">We could not find your payment. </span>
                {r.payment_note ?? "Contact the organising committee with your Registration ID and payment details."}
              </p>
            )}
            {r.status_reason && (
              <p className="mt-3 rounded-lg border border-line bg-ink/50 p-4 text-sm text-mist">
                <span className="font-semibold text-paper">Note from the committee: </span>
                {r.status_reason}
              </p>
            )}
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
              {r.jersey_name && (
                <div>
                  <dt className="text-steel">Name on jersey</dt>
                  <dd>{r.jersey_name}{r.tshirt_size ? `, size ${r.tshirt_size}` : ""}</dd>
                </div>
              )}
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
                  flat_number: v.flat_number.trim().toUpperCase(),
                  jersey_name: r.jersey_name,
                  tshirt_size: r.tshirt_size,
                  payment_status: r.payment_status,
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
