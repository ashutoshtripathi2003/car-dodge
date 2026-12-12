"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { describeAction } from "@/lib/audit-labels";

type F = { actor: string; area: string; q: string; from: string; to: string };

export function AuditFilters({ admins, areas, initial }: { admins: { id: string; full_name: string }[]; areas: Record<string, string>; initial: F }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const apply = (next: F) => {
    const p = new URLSearchParams(Object.entries(next).filter(([, x]) => x));
    router.push(`/admin/audit${p.size ? `?${p}` : ""}`);
  };
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); apply(v); }}>
      <Field label="Search" htmlFor="au-q" className="w-56"><Input id="au-q" type="search" placeholder="Action, email or record" value={v.q} onChange={(e) => setV({ ...v, q: e.target.value })} /></Field>
      <Field label="Administrator" htmlFor="au-actor" className="w-48">
        <Select id="au-actor" value={v.actor} onChange={(e) => setV({ ...v, actor: e.target.value })}>
          <option value="">Anyone</option>
          {admins.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
        </Select>
      </Field>
      <Field label="Area" htmlFor="au-area" className="w-48">
        <Select id="au-area" value={v.area} onChange={(e) => setV({ ...v, area: e.target.value })}>
          <option value="">Everything</option>
          {Object.entries(areas).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Field>
      <Field label="From" htmlFor="au-from" className="w-40"><Input id="au-from" type="date" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} /></Field>
      <Field label="To" htmlFor="au-to" className="w-40"><Input id="au-to" type="date" value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} /></Field>
      <Button type="submit">Apply filters</Button>
      {Object.values(initial).some(Boolean) && <Button type="button" variant="ghost" onClick={() => { const empty = { actor: "", area: "", q: "", from: "", to: "" }; setV(empty); apply(empty); }}>Clear</Button>}
    </form>
  );
}

export function AuditDetails({ details, action }: { details: Record<string, unknown>; action: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Details</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={describeAction(action)} size="lg">
        <pre className="max-h-[60vh] overflow-auto rounded-lg bg-ink p-4 text-xs leading-relaxed text-mist">{JSON.stringify(details, null, 2)}</pre>
      </Dialog>
    </>
  );
}
