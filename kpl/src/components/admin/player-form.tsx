"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { BATTING_STYLES, BOWLING_STYLES, GENDERS, PLAYING_ROLES, REGISTRATION_STATUSES, SKILL_LEVELS, label } from "@/lib/labels";
import type { ActionResult } from "@/lib/errors";

export interface PlayerFormValues {
  full_name: string; date_of_birth: string; gender: string; mobile: string; whatsapp: string; email: string; city: string; address: string;
  playing_role: string; batting_style: string; bowling_style: string; experience_years: string; skill_level: string; preferred_position: string;
  experience_summary: string; previous_tournaments: string; achievements: string; status: string;
}

export const EMPTY_PLAYER: PlayerFormValues = {
  full_name: "", date_of_birth: "", gender: "", mobile: "", whatsapp: "", email: "", city: "", address: "", playing_role: "",
  batting_style: "", bowling_style: "", experience_years: "", skill_level: "intermediate", preferred_position: "",
  experience_summary: "", previous_tournaments: "", achievements: "", status: "approved",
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
      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-paper">Personal details</legend>
        <Field label="Full name" htmlFor="pl-full_name" required error={err("full_name")} className="lg:col-span-2"><Input {...f("full_name")} /></Field>
        <Field label="Date of birth" htmlFor="pl-date_of_birth" required error={err("date_of_birth")}><Input type="date" {...f("date_of_birth")} /></Field>
        <Field label="Gender" htmlFor="pl-gender" error={err("gender")}>
          <Select {...f("gender")}><option value="">Not specified</option>{GENDERS.map((g) => <option key={g} value={g}>{label(g)}</option>)}</Select>
        </Field>
        <Field label="Mobile" htmlFor="pl-mobile" required error={err("mobile")}><Input type="tel" {...f("mobile")} /></Field>
        <Field label="WhatsApp" htmlFor="pl-whatsapp" error={err("whatsapp")}><Input type="tel" {...f("whatsapp")} /></Field>
        <Field label="Email" htmlFor="pl-email" error={err("email")}><Input type="email" {...f("email")} /></Field>
        <Field label="City" htmlFor="pl-city" required error={err("city")}><Input {...f("city")} /></Field>
        <Field label="Address" htmlFor="pl-address" error={err("address")} className="sm:col-span-2 lg:col-span-1"><Input {...f("address")} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-paper">Cricket profile</legend>
        <Field label="Playing role" htmlFor="pl-playing_role" required error={err("playing_role")}>
          <Select {...f("playing_role")}><option value="">Choose</option>{PLAYING_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
        </Field>
        <Field label="Batting style" htmlFor="pl-batting_style" required error={err("batting_style")}>
          <Select {...f("batting_style")}><option value="">Choose</option>{BATTING_STYLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
        </Field>
        <Field label="Bowling style" htmlFor="pl-bowling_style" required error={err("bowling_style")}>
          <Select {...f("bowling_style")}><option value="">Choose</option>{BOWLING_STYLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
        </Field>
        <Field label="Skill level" htmlFor="pl-skill_level" required error={err("skill_level")}>
          <Select {...f("skill_level")}>{SKILL_LEVELS.map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
        </Field>
        <Field label="Experience (years)" htmlFor="pl-experience_years" error={err("experience_years")}><Input type="number" min={0} max={60} {...f("experience_years")} /></Field>
        <Field label="Preferred position" htmlFor="pl-preferred_position" error={err("preferred_position")}><Input {...f("preferred_position")} /></Field>
        <Field label="About" htmlFor="pl-experience_summary" error={err("experience_summary")} className="sm:col-span-2 lg:col-span-3"><Textarea rows={3} {...f("experience_summary")} /></Field>
        <Field label="Previous tournaments" htmlFor="pl-previous_tournaments" error={err("previous_tournaments")} className="lg:col-span-3 sm:col-span-2"><Textarea rows={3} {...f("previous_tournaments")} /></Field>
        <Field label="Achievements" htmlFor="pl-achievements" error={err("achievements")} className="lg:col-span-3 sm:col-span-2"><Textarea rows={3} {...f("achievements")} /></Field>
      </fieldset>
      {showStatus && (
        <Field label="Registration status" htmlFor="pl-status" className="max-w-xs">
          <Select {...f("status")}>{REGISTRATION_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
        </Field>
      )}
      <div className="flex justify-end border-t border-line pt-5">
        <Button type="submit" size="lg" loading={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}
