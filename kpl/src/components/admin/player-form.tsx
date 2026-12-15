"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { PAYMENT_STATUSES, PLAYING_ROLES, REGISTRATION_STATUSES, TSHIRT_SIZES, label } from "@/lib/labels";
import type { ActionResult } from "@/lib/errors";

export interface PlayerFormValues {
  full_name: string;
  flat_number: string;
  mobile: string;
  jersey_name: string;
  tshirt_size: string;
  playing_role: string;
  payment_utr: string;
  payment_status: string;
  status: string;
}

export const EMPTY_PLAYER: PlayerFormValues = {
  full_name: "", flat_number: "", mobile: "", jersey_name: "", tshirt_size: "", playing_role: "", payment_utr: "",
  payment_status: "offline", status: "approved",
};

export function PlayerForm({
  initial, submitLabel, showStatus, onSubmit, before,
}: {
  initial: PlayerFormValues;
  submitLabel: string;
  showStatus?: boolean;
  onSubmit: (v: PlayerFormValues) => Promise<ActionResult<unknown>>;
  before?: React.ReactNode;
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const set = (k: keyof PlayerFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const f = (k: keyof PlayerFormValues) => ({ id: `pl-${k}`, value: v[k], onChange: set(k), "aria-invalid": Boolean(errors[k]) || undefined });
  const err = (k: string) => errors[k];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await onSubmit(v);
      if (res.ok) {
        setErrors({});
        if (res.message) toast.success(res.message);
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-8" noValidate>
      {before}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Full name" htmlFor="pl-full_name" required error={err("full_name")} className="lg:col-span-2"><Input {...f("full_name")} /></Field>
        <Field label="Flat number" htmlFor="pl-flat_number" required error={err("flat_number")}><Input autoCapitalize="characters" {...f("flat_number")} /></Field>
        <Field label="Mobile number" htmlFor="pl-mobile" error={err("mobile")} hint="10 digits"><Input type="tel" inputMode="tel" maxLength={16} {...f("mobile")} /></Field>
        <Field label="Name on jersey" htmlFor="pl-jersey_name" error={err("jersey_name")} hint="Up to 15 letters"><Input maxLength={15} autoCapitalize="characters" {...f("jersey_name")} /></Field>
        <Field label="T-shirt size" htmlFor="pl-tshirt_size" error={err("tshirt_size")}>
          <Select {...f("tshirt_size")}><option value="">Not given</option>{TSHIRT_SIZES.map((r) => <option key={r} value={r}>{r}</option>)}</Select>
        </Field>
        <Field label="Playing role" htmlFor="pl-playing_role" error={err("playing_role")} hint="Optional. Shown on the auction screen.">
          <Select {...f("playing_role")}><option value="">Not set</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
        </Field>
        <Field label="UPI reference number (UTR)" htmlFor="pl-payment_utr" error={err("payment_utr")} hint="12 digits. Leave empty for cash payments.">
          <Input inputMode="numeric" maxLength={16} {...f("payment_utr")} />
        </Field>
      </div>
      {showStatus && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Payment" htmlFor="pl-payment_status" error={err("payment_status")} hint="Paid offline means cash or another payment the committee has already received.">
            <Select {...f("payment_status")}>{PAYMENT_STATUSES.filter((p) => p !== "rejected").map((p) => <option key={p} value={p}>{label(p)}</option>)}</Select>
          </Field>
          <Field label="Registration status" htmlFor="pl-status" error={err("status")}>
            <Select {...f("status")}>{REGISTRATION_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
          </Field>
        </div>
      )}
      <div className="flex justify-end border-t border-line pt-5">
        <Button type="submit" size="lg" loading={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}
