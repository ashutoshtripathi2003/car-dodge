"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge, PAYMENT_TONE } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { formatDate } from "@/lib/format";
import { label, ROLE_SHORT, type PlayingRole } from "@/lib/labels";
import { bulkSetArchived, deletePlayers } from "./actions";

export interface PlayerRow {
  id: string;
  registration_id: string;
  full_name: string;
  flat_number: string | null;
  jersey_name: string | null;
  tshirt_size: string | null;
  playing_role: PlayingRole | null;
  payment_status: string;
  payment_utr: string | null;
  status: string;
  auction_eligible: boolean;
  auction_status: string;
  team_short_name: string | null;
  is_archived: boolean;
  source: string;
  created_at: string;
}


const AUCTION_TEXT: Record<string, string> = {
  eligible: "Ready", not_in_pool: "", queued: "In pool", live: "On the block", sold: "Sold", unsold: "Unsold", withdrawn: "Withdrawn",
};

type Pending = { kind: "archive"; value: boolean } | { kind: "delete" } | null;

export function PlayerTable({ rows, canReview, canDelete = false }: { rows: PlayerRow[]; canReview: boolean; canDelete?: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Pending>(null);
  const [busy, start] = useTransition();
  const all = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = [...selected];

  function run() {
    if (!pending) return;
    start(async () => {
      const res = pending.kind === "archive" ? await bulkSetArchived({ ids, archived: pending.value }) : await deletePlayers({ ids });
      if (res.ok) {
        toast.success(res.message);
        setSelected(new Set());
        setPending(null);
        router.refresh();
      } else toast.error(res.error);
    });
  }

  return (
    <>
      {canReview && selected.size > 0 && (
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-gold/30 bg-night-2 px-5 py-2.5 lg:top-0" role="toolbar" aria-label="Bulk actions">
          <span className="mr-2 text-sm font-semibold">{selected.size} selected</span>
          <Button size="sm" variant="subtle" onClick={() => setPending({ kind: "archive", value: !rows.find((r) => selected.has(r.id))?.is_archived })}>
            {rows.find((r) => selected.has(r.id))?.is_archived ? "Restore" : "Archive"}
          </Button>
          {canDelete && <Button size="sm" variant="danger" onClick={() => setPending({ kind: "delete" })}>Delete permanently</Button>}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-line text-left text-xs text-steel">
            <tr>
              {canReview && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Select all on this page" checked={all} onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} className="size-4 accent-[var(--color-gold)]" />
                </th>
              )}
              <th className="px-3 py-3 font-medium">Player</th>
              <th className="px-3 py-3 font-medium">Flat</th>
              <th className="px-3 py-3 font-medium">Jersey</th>
              <th className="px-3 py-3 font-medium">Role</th>
              <th className="px-3 py-3 font-medium">Payment</th>
              <th className="px-3 py-3 font-medium">Auction</th>
              <th className="px-3 py-3 font-medium">Registered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {rows.map((r) => (
              <tr key={r.id} className={selected.has(r.id) ? "bg-gold/[0.06]" : "hover:bg-white/[0.02]"}>
                {canReview && (
                  <td className="px-4 py-2.5">
                    <input type="checkbox" aria-label={`Select ${r.full_name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-[var(--color-gold)]" />
                  </td>
                )}
                <td className="px-3 py-2.5">
                  <Link href={`/admin/players/${r.id}`} className="font-medium text-paper hover:text-gold-light">{r.full_name}</Link>
                  <span className="block text-xs text-steel tabular">{r.registration_id}{r.is_archived ? ", archived" : ""}</span>
                </td>
                <td className="px-3 py-2.5 tabular text-mist">{r.flat_number ?? "—"}</td>
                <td className="px-3 py-2.5 text-mist">
                  {r.jersey_name ?? "—"}
                  {r.tshirt_size && <span className="ml-1.5 text-xs text-steel">{r.tshirt_size}</span>}
                </td>
                <td className="px-3 py-2.5">{r.playing_role ? <span title={label(r.playing_role)}>{ROLE_SHORT[r.playing_role]}</span> : <span className="text-steel">—</span>}</td>
                <td className="px-3 py-2.5">
                  <Badge tone={PAYMENT_TONE[r.payment_status] ?? "neutral"}>{label(r.payment_status)}</Badge>
                  {r.payment_utr && <span className="mt-0.5 block text-xs text-steel tabular">{r.payment_utr}</span>}
                </td>
                <td className="px-3 py-2.5 text-mist">
                  {r.auction_status === "sold" ? <span className="font-semibold text-gold-light">{r.team_short_name}</span> : AUCTION_TEXT[r.auction_status] ?? label(r.auction_status)}
                </td>
                <td className="px-3 py-2.5 text-steel">{formatDate(r.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        title={
          pending?.kind === "delete" ? `Delete ${selected.size} player${selected.size === 1 ? "" : "s"} permanently?`
          : pending?.kind === "archive" ? (pending.value ? `Archive ${selected.size} player${selected.size === 1 ? "" : "s"}?` : `Restore ${selected.size} player${selected.size === 1 ? "" : "s"}?`)
          : ""
        }
        description={
          pending?.kind === "archive" && pending.value ? "Archived players are hidden from lists and left out of the auction. You can restore them later."
          : pending?.kind === "delete" ? "Their registration, photo and payment screenshot are erased for good. This cannot be undone. Players on a team or in an auction cannot be deleted."
          : undefined
        }
        confirmWord={pending?.kind === "delete" ? "DELETE" : undefined}
        confirmLabel={pending?.kind === "delete" ? "Delete permanently" : pending?.value ? "Archive" : "Restore"}
        tone={pending?.kind === "delete" ? "danger" : "gold"}
      />
    </>
  );
}
