"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { MediaUpload } from "@/components/admin/media-upload";
import { slugify } from "@/lib/format";
import { createTeam, updateTeam } from "./actions";

export interface TeamFormValues {
  name: string; short_name: string; slug: string; primary_color: string; secondary_color: string; owner_name: string;
  representative_name: string; description: string; initial_purse: string; max_squad_size: string; sort_order: string;
  is_active: boolean; logo_path: string | null; owner_phone: string; owner_email: string; representative_phone: string; representative_email: string;
}

export function TeamForm({ id, initial }: { id?: string; initial: TeamFormValues }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const [slugTouched, setSlugTouched] = useState(Boolean(id));
  const set = (k: keyof TeamFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const val = e.target.value;
    setV((s) => ({ ...s, [k]: val, ...(k === "name" && !slugTouched ? { slug: slugify(val) } : {}) }));
  };
  const f = (k: keyof TeamFormValues) => ({ id: `tm-${k}`, name: k, value: String(v[k] ?? ""), onChange: set(k), "aria-invalid": Boolean(errors[k]) || undefined });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const payload = { ...v, max_squad_size: v.max_squad_size || null };
      const res = id ? await updateTeam(id, payload) : await createTeam(payload);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        return void toast.error(res.error);
      }
      setErrors({});
      toast.success(res.message);
      if (!id && res.data && typeof res.data === "object" && "id" in res.data) router.push(`/admin/teams/${(res.data as { id: string }).id}`);
      else router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-8" noValidate>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Team name" htmlFor="tm-name" required error={errors.name} className="lg:col-span-2"><Input {...f("name")} /></Field>
        <Field label="Short name" htmlFor="tm-short_name" required error={errors.short_name} hint="2 to 5 letters, e.g. KKR"><Input {...f("short_name")} className="uppercase" maxLength={5} /></Field>
        <Field label="Web address" htmlFor="tm-slug" required error={errors.slug} hint={`/teams/${v.slug || "team-name"}`}>
          <Input {...f("slug")} onChange={(e) => { setSlugTouched(true); set("slug")(e); }} />
        </Field>
        <Field label="Primary colour" htmlFor="tm-primary_color" error={errors.primary_color}>
          <div className="flex gap-2"><input type="color" aria-label="Pick primary colour" value={v.primary_color} onChange={set("primary_color")} className="h-11 w-12 cursor-pointer rounded-lg border border-line bg-transparent" /><Input {...f("primary_color")} /></div>
        </Field>
        <Field label="Secondary colour" htmlFor="tm-secondary_color" error={errors.secondary_color}>
          <div className="flex gap-2"><input type="color" aria-label="Pick secondary colour" value={v.secondary_color} onChange={set("secondary_color")} className="h-11 w-12 cursor-pointer rounded-lg border border-line bg-transparent" /><Input {...f("secondary_color")} /></div>
        </Field>
        <Field label="Purse" htmlFor="tm-initial_purse" required error={errors.initial_purse} hint="Total budget for the auction"><Input type="number" min={0} step={1000} {...f("initial_purse")} /></Field>
        <Field label="Squad limit" htmlFor="tm-max_squad_size" error={errors.max_squad_size} hint="Blank uses the auction default"><Input type="number" min={1} max={50} {...f("max_squad_size")} /></Field>
        <Field label="Description" htmlFor="tm-description" error={errors.description} className="sm:col-span-2 lg:col-span-4"><Textarea rows={3} {...f("description")} /></Field>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-mist">Owner photo</p>
        <MediaUpload folder="teams" value={v.logo_path} onChange={(p) => setV((s) => ({ ...s, logo_path: p }))} label="Upload owner photo" hint="A clear photo of the owner's face. Shown in a circle on the big screen and the Teams page. A team logo also works." />
      </div>
      <fieldset className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="px-1 text-sm font-semibold">Owner and representative</legend>
        <p className="text-xs text-steel sm:col-span-2 lg:col-span-3">Names appear on the public team page. Phone numbers and email addresses stay private.</p>
        <Field label="Owner name" htmlFor="tm-owner_name" error={errors.owner_name}><Input {...f("owner_name")} /></Field>
        <Field label="Owner phone" htmlFor="tm-owner_phone" error={errors.owner_phone}><Input type="tel" {...f("owner_phone")} /></Field>
        <Field label="Owner email" htmlFor="tm-owner_email" error={errors.owner_email}><Input type="email" {...f("owner_email")} /></Field>
        <Field label="Representative name" htmlFor="tm-representative_name" error={errors.representative_name}><Input {...f("representative_name")} /></Field>
        <Field label="Representative phone" htmlFor="tm-representative_phone" error={errors.representative_phone}><Input type="tel" {...f("representative_phone")} /></Field>
        <Field label="Representative email" htmlFor="tm-representative_email" error={errors.representative_email}><Input type="email" {...f("representative_email")} /></Field>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <div className="flex items-center gap-6">
          <Checkbox id="tm-active" checked={v.is_active} onChange={(e) => setV((s) => ({ ...s, is_active: e.target.checked }))} label="Show on the website and in the auction" />
          <Field label="Display order" htmlFor="tm-sort_order" className="w-28"><Input type="number" {...f("sort_order")} /></Field>
        </div>
        <Button type="submit" size="lg" loading={busy}>{id ? "Save team" : "Create team"}</Button>
      </div>
    </form>
  );
}
