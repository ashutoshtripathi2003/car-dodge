"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Panel, PanelHeader, EmptyState } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm";
import { MediaUpload } from "@/components/admin/media-upload";
import { publicStorageUrl } from "@/lib/env";
import { label, SPONSOR_TIERS } from "@/lib/labels";
import { deleteSponsor, saveSponsor } from "../content-actions";

interface Sponsor { id: string; name: string; tier: string; logo_path: string | null; website_url: string | null; sort_order: number; is_active: boolean }

export function SponsorsManager({ sponsors }: { sponsors: Sponsor[] }) {
  const [editing, setEditing] = useState<Sponsor | "new" | null>(null);
  return (
    <Panel>
      <PanelHeader title={`${sponsors.length} sponsor${sponsors.length === 1 ? "" : "s"}`} actions={<Button size="sm" onClick={() => setEditing("new")}>Add sponsor</Button>} />
      {sponsors.length ? (
        <ul className="divide-y divide-line">
          {sponsors.map((s) => (
            <li key={s.id} className="flex items-center gap-4 px-5 py-3">
              <div className="grid h-12 w-24 place-items-center rounded-lg bg-white/90 p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.logo_path ? <img src={publicStorageUrl(s.logo_path)!} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-ink">{s.name}</span>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.name} {!s.is_active && <span className="text-xs text-steel">(hidden)</span>}</p>
                <p className="text-xs text-steel">{label(s.tier)}{s.website_url ? `, ${s.website_url}` : ""}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>Edit</Button>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No sponsors yet">Add title, associate and partner sponsors with their logos.</EmptyState>}
      {editing && <SponsorDialog sponsor={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Panel>
  );
}

function SponsorDialog({ sponsor, onClose }: { sponsor: Sponsor | null; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({ name: sponsor?.name ?? "", tier: sponsor?.tier ?? "partner", website_url: sponsor?.website_url ?? "", sort_order: String(sponsor?.sort_order ?? 0), is_active: sponsor?.is_active ?? true, logo_path: sponsor?.logo_path ?? null });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const [del, setDel] = useState(false);
  return (
    <Dialog open onClose={onClose} title={sponsor ? `Edit ${sponsor.name}` : "Add sponsor"}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSponsor(sponsor?.id ?? null, v);
          if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
        });
      }}>
        <Field label="Name" htmlFor="sp-name" required error={errors.name}><Input id="sp-name" value={v.name} onChange={(e) => setV((s) => ({ ...s, name: e.target.value }))} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tier" htmlFor="sp-tier"><Select id="sp-tier" value={v.tier} onChange={(e) => setV((s) => ({ ...s, tier: e.target.value }))}>{SPONSOR_TIERS.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></Field>
          <Field label="Order" htmlFor="sp-order"><Input id="sp-order" type="number" value={v.sort_order} onChange={(e) => setV((s) => ({ ...s, sort_order: e.target.value }))} /></Field>
        </div>
        <Field label="Website" htmlFor="sp-url" error={errors.website_url}><Input id="sp-url" type="url" placeholder="https://" value={v.website_url} onChange={(e) => setV((s) => ({ ...s, website_url: e.target.value }))} /></Field>
        <div><p className="mb-2 text-sm font-medium text-mist">Logo</p><MediaUpload folder="sponsors" aspect="wide" value={v.logo_path} onChange={(p) => setV((s) => ({ ...s, logo_path: p }))} /></div>
        <Checkbox id="sp-active" checked={v.is_active} onChange={(e) => setV((s) => ({ ...s, is_active: e.target.checked }))} label="Show on the website" />
        <div className="flex justify-between border-t border-line pt-4">
          <div>{sponsor && <Button type="button" variant="ghost" onClick={() => setDel(true)}>Remove</Button>}</div>
          <div className="flex gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save sponsor</Button></div>
        </div>
      </form>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title={`Remove ${sponsor?.name}?`} confirmLabel="Remove sponsor" tone="danger"
        onConfirm={() => start(async () => { const r = await deleteSponsor(sponsor!.id); if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else toast.error(r.error); })} />
    </Dialog>
  );
}
