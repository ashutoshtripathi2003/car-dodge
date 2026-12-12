"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { formatMoney } from "@/lib/format";
import { label } from "@/lib/labels";
import { assignPlayer, deleteTeam, releasePlayer, searchAvailablePlayers, setCaptain } from "../actions";

interface Member { id: string; acquisition: string; price: number; player: { id: string; registration_id: string; full_name: string; playing_role: string } }

export function SquadManager({ teamId, captainId, members, currency }: { teamId: string; captainId: string | null; members: Member[]; currency: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [release, setRelease] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
    });
  return (
    <div>
      {members.length ? (
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-medium">
                  {m.player.full_name}
                  {captainId === m.player.id && <Crown className="size-4 text-gold" aria-label="Captain" />}
                </p>
                <p className="text-xs text-steel">{m.player.registration_id}, {label(m.player.playing_role)}, {label(m.acquisition)}{m.price ? ` for ${formatMoney(m.price, currency)}` : ""}</p>
              </div>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => setCaptain(teamId, captainId === m.player.id ? null : m.player.id))}>
                {captainId === m.player.id ? "Clear captain" : "Make captain"}
              </Button>
              {m.acquisition !== "auction" && <Button size="sm" variant="ghost" onClick={() => setRelease(m)}>Release</Button>}
            </li>
          ))}
        </ul>
      ) : <p className="px-5 py-5 text-sm text-steel">No players yet.</p>}
      <div className="border-t border-line p-4">
        <Button variant="outline" onClick={() => setAdding(true)}>Add a retained or direct signing</Button>
      </div>
      <AddPlayer open={adding} onClose={() => setAdding(false)} teamId={teamId} />
      <ConfirmDialog
        open={Boolean(release)}
        onClose={() => setRelease(null)}
        title={`Release ${release?.player.full_name}?`}
        description={release?.price ? `${formatMoney(release.price, currency)} goes back into the purse.` : "The player becomes available again."}
        confirmLabel="Release player"
        tone="danger"
        busy={busy}
        onConfirm={() => { if (release) act(() => releasePlayer(release.id, teamId)); setRelease(null); }}
      />
    </div>
  );
}

function AddPlayer({ open, onClose, teamId }: { open: boolean; onClose: () => void; teamId: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; registration_id: string; full_name: string; playing_role: string }[]>([]);
  const [pick, setPick] = useState<string>("");
  const [price, setPrice] = useState("0");
  const [type, setType] = useState<"direct" | "retained">("retained");
  const [busy, start] = useTransition();
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      const r = await searchAvailablePlayers(q);
      if (r.ok) setResults(r.data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);
  return (
    <Dialog open={open} onClose={onClose} title="Add a player to the squad">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await assignPlayer({ teamId, playerId: pick, price: Number(price) || 0, type });
            if (r.ok) { toast.success(r.message); onClose(); setPick(""); router.refresh(); } else toast.error(r.error);
          });
        }}
      >
        <Field label="Find an approved player" htmlFor="ap-q" hint="Players already in a squad or in a live auction pool are not listed.">
          <Input id="ap-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or Registration ID" autoFocus />
        </Field>
        <div role="listbox" aria-label="Players" className="max-h-56 overflow-auto rounded-lg border border-line">
          {results.length ? results.map((r) => (
            <button type="button" role="option" aria-selected={pick === r.id} key={r.id} onClick={() => setPick(r.id)}
              className={`flex w-full justify-between px-3 py-2 text-left text-sm ${pick === r.id ? "bg-gold/15 text-gold-light" : "hover:bg-white/5"}`}>
              <span>{r.full_name}</span><span className="text-steel">{r.registration_id}, {label(r.playing_role)}</span>
            </button>
          )) : <p className="px-3 py-3 text-sm text-steel">No matching players.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Signing type" htmlFor="ap-type">
            <Select id="ap-type" value={type} onChange={(e) => setType(e.target.value as "direct" | "retained")}>
              <option value="retained">Retained</option><option value="direct">Direct signing</option>
            </Select>
          </Field>
          <Field label="Price" htmlFor="ap-price" hint="Deducted from the purse">
            <Input id="ap-price" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!pick} loading={busy}>Add to squad</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function DeleteTeam({ id, name, hasPlayers }: { id: string; name: string; hasPlayers: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)} disabled={hasPlayers} title={hasPlayers ? "Release all players first" : undefined}>Delete team</Button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} title={`Delete ${name}?`} description="This cannot be undone." confirmLabel="Delete team" tone="danger" busy={busy}
        onConfirm={() => start(async () => { const r = await deleteTeam(id); if (r.ok) { toast.success(r.message); router.push("/admin/teams"); } else toast.error(r.error); })} />
    </>
  );
}
