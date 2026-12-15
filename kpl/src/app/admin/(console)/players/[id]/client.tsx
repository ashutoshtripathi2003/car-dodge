"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Textarea } from "@/components/ui/field";
import { PlayerForm, type PlayerFormValues } from "@/components/admin/player-form";
import { PhotoUploader } from "@/components/admin/photo-uploader";
import { formatDateTime } from "@/lib/format";
import { label } from "@/lib/labels";
import type { Player } from "@/lib/types";
import {
  addNote, bulkSetArchived, bulkSetEligibility, deletePlayers, openDocument, openPaymentProof, setPaymentStatus, setPlayerPhoto, setPlayerStatus, updatePlayer,
} from "../actions";

type Pending = { kind: "status"; status: string } | { kind: "eligible"; value: boolean } | { kind: "archive"; value: boolean } | { kind: "delete" } | null;

export function PlayerControls({ player, canDelete = false }: { player: { id: string; status: string; auction_eligible: boolean; is_archived: boolean; in_squad: boolean; paid: boolean }; canDelete?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending>(null);
  const [busy, start] = useTransition();
  const statuses = (["under_review", "approved", "incomplete", "rejected"] as const).filter((s) => s !== player.status);

  function run(reason: string) {
    if (!pending) return;
    start(async () => {
      const res =
        pending.kind === "status" ? await setPlayerStatus(player.id, pending.status, reason || undefined)
        : pending.kind === "eligible" ? await bulkSetEligibility({ ids: [player.id], eligible: pending.value })
        : pending.kind === "archive" ? await bulkSetArchived({ ids: [player.id], archived: pending.value })
        : await deletePlayers({ ids: [player.id] });
      if (res.ok && pending.kind === "delete") {
        toast.success(res.message);
        router.replace("/admin/players");
        return;
      }
      if (res.ok) {
        toast.success(pending.kind === "status" ? `Status set to ${label(pending.status)}.` : res.message);
        setPending(null);
        router.refresh();
      } else toast.error(res.error);
    });
  }
  const needsReason = pending?.kind === "status" && ["rejected", "incomplete"].includes(pending.status);
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-night/60 p-3">
      {player.in_squad ? (
        <p className="px-2 text-sm text-steel">This player is in a squad. Release them from the team before changing status.</p>
      ) : (
        <>
          {statuses.map((s) => (
            <Button
              key={s}
              size="sm"
              variant={s === "approved" ? "gold" : s === "rejected" ? "danger" : "subtle"}
              disabled={s === "approved" && !player.paid}
              title={s === "approved" && !player.paid ? "Verify the payment first" : undefined}
              onClick={() => setPending({ kind: "status", status: s })}
            >
              {s === "approved" ? "Approve" : s === "rejected" ? "Reject" : s === "incomplete" ? "Mark incomplete" : "Move to review"}
            </Button>
          ))}
          {!player.paid && player.status !== "approved" && <span className="px-1 text-xs text-steel">Verify the payment to approve.</span>}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          {player.status === "approved" && !player.is_archived && (
            <Button size="sm" variant="subtle" onClick={() => setPending({ kind: "eligible", value: !player.auction_eligible })}>
              {player.auction_eligible ? "Remove auction eligibility" : "Mark auction-eligible"}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "archive", value: !player.is_archived })}>
            {player.is_archived ? "Restore" : "Archive"}
          </Button>
          {canDelete && (
            <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setPending({ kind: "delete" })}>
              Delete permanently
            </Button>
          )}
        </>
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        requireReason={needsReason}
        reasonLabel="Note for the player (shown on their status page)"
        confirmWord={pending?.kind === "delete" ? "DELETE" : undefined}
        title={pending?.kind === "delete" ? "Delete this player permanently?" : pending?.kind === "status" ? `Set status to ${label(pending.status)}?` : pending?.kind === "eligible" ? (pending.value ? "Mark this player auction-eligible?" : "Remove auction eligibility?") : pending?.value ? "Archive this player?" : "Restore this player?"}
        description={pending?.kind === "delete" ? "Their registration, photo and payment screenshot are erased for good. This cannot be undone. To hide a player and keep the record, use Archive instead." : pending?.kind === "archive" && pending.value ? "Archived players are hidden from lists and lose auction eligibility." : undefined}
        confirmLabel={pending?.kind === "delete" ? "Delete permanently" : pending?.kind === "status" ? `Set to ${label(pending.status)}` : pending?.kind === "eligible" ? (pending.value ? "Mark eligible" : "Remove") : pending?.value ? "Archive" : "Restore"}
        tone={pending?.kind === "delete" || (pending?.kind === "status" && pending.status === "rejected") ? "danger" : "gold"}
      />
    </div>
  );
}

export function PlayerEditor({ player, photoUrl }: { player: Player; photoUrl: string | null }) {
  const initial: PlayerFormValues = {
    full_name: player.full_name,
    flat_number: player.flat_number ?? "",
    mobile: player.mobile ?? "",
    jersey_name: player.jersey_name ?? "",
    tshirt_size: player.tshirt_size ?? "",
    playing_role: player.playing_role ?? "",
    payment_utr: player.payment_utr ?? "",
    payment_status: player.payment_status,
    status: player.status,
  };
  return (
    <PlayerForm
      initial={initial}
      submitLabel="Save changes"
      onSubmit={(v) => updatePlayer(player.id, v)}
      before={
        <div>
          <p className="mb-2 text-sm font-medium text-mist">Photo</p>
          <PhotoUploader url={photoUrl} onUploaded={async (path) => { const r = await setPlayerPhoto(player.id, path, "photo"); if (r.ok) toast.success(r.message); else toast.error(r.error); }} />
        </div>
      }
    />
  );
}

type PaymentAction = "verified" | "rejected" | "offline";

export function PaymentPanel({
  player, fee, canReview,
}: {
  player: Pick<Player, "id" | "payment_status" | "payment_utr" | "payment_amount" | "payment_proof_path" | "payment_note" | "payment_verified_at" | "status">;
  fee: number;
  canReview: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<PaymentAction | null>(null);
  const [busy, start] = useTransition();
  const [opening, setOpening] = useState(false);

  function run(note: string) {
    if (!pending) return;
    start(async () => {
      const res = await setPaymentStatus({ ids: [player.id], status: pending, note: note || undefined });
      if (res.ok) {
        toast.success(res.message);
        setPending(null);
        router.refresh();
      } else toast.error(res.error);
    });
  }
  async function openProof() {
    setOpening(true);
    const res = await openPaymentProof(player.id);
    setOpening(false);
    if (res.ok && res.data) window.open(res.data, "_blank", "noopener,noreferrer");
    else if (!res.ok) toast.error(res.error);
  }

  const amount = player.payment_amount ?? fee;
  const options = (["verified", "rejected", "offline"] as const).filter((s) => s !== player.payment_status);
  return (
    <div className="space-y-4 p-5">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[140px_1fr]">
        <dt className="text-steel">Status</dt>
        <dd>{label(player.payment_status)}{player.payment_verified_at && player.payment_status !== "pending" ? `, ${formatDateTime(player.payment_verified_at)}` : ""}</dd>
        {player.payment_utr && (
          <>
            <dt className="text-steel">UPI reference</dt>
            <dd className="font-display text-xl tracking-[0.08em] tabular">{player.payment_utr}</dd>
            <dt className="text-steel">Amount due</dt>
            <dd>₹{amount.toLocaleString("en-IN")}</dd>
          </>
        )}
        {player.payment_note && (
          <>
            <dt className="text-steel">Note</dt>
            <dd className="whitespace-pre-line">{player.payment_note}</dd>
          </>
        )}
      </dl>
      {player.payment_status === "pending" && (
        <p className="rounded-lg border border-line bg-ink/50 p-3 text-sm text-mist">
          Find UPI reference {player.payment_utr} for ₹{amount.toLocaleString("en-IN")} in the committee&rsquo;s bank or UPI app before verifying. A screenshot alone is not proof of payment.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {player.payment_proof_path && (
          <Button size="sm" variant="outline" loading={opening} onClick={openProof}>
            <FileText className="size-4" aria-hidden /> Open screenshot
          </Button>
        )}
        {canReview && options.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={s === "verified" ? "gold" : s === "rejected" ? "danger" : "subtle"}
            disabled={s === "rejected" && player.status === "approved"}
            onClick={() => setPending(s)}
          >
            {s === "verified" ? "Payment found: verify" : s === "rejected" ? "Payment not found" : "Mark paid offline"}
          </Button>
        ))}
      </div>
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        requireReason={pending === "rejected"}
        reasonLabel={pending === "rejected" ? "Message for the player (shown on their status page)" : "Note (optional)"}
        title={pending === "verified" ? "Verify this payment?" : pending === "rejected" ? "Mark this payment as not found?" : "Mark as paid offline?"}
        description={
          pending === "verified" ? `Only verify after you have seen UPI reference ${player.payment_utr ?? ""} for ₹${amount.toLocaleString("en-IN")} in the bank account.`
          : pending === "rejected" ? "The player sees your message when they check their status."
          : "Use this when the player paid in cash or by another method the committee has received."
        }
        confirmLabel={pending === "verified" ? "Verify payment" : pending === "rejected" ? "Payment not found" : "Mark paid offline"}
        tone={pending === "rejected" ? "danger" : "gold"}
      />
    </div>
  );
}

export function DocumentList({ docs }: { docs: { id: string; doc_type: string; file_name: string; size_bytes: number; created_at: string }[] }) {
  const [opening, setOpening] = useState<string | null>(null);
  async function open(id: string) {
    setOpening(id);
    const res = await openDocument(id);
    setOpening(null);
    if (res.ok && res.data) window.open(res.data, "_blank", "noopener,noreferrer");
    else if (!res.ok) toast.error(res.error);
  }
  if (!docs.length) return <p className="px-5 py-4 text-sm text-steel">No documents uploaded.</p>;
  return (
    <ul className="divide-y divide-line">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-3 px-5 py-3 text-sm">
          <FileText className="size-4 shrink-0 text-gold" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{d.file_name}</span>
            <span className="text-xs text-steel">{label(d.doc_type)}, {d.size_bytes < 1024 * 1024 ? `${Math.max(1, Math.round(d.size_bytes / 1024))} KB` : `${(d.size_bytes / 1048576).toFixed(1)} MB`}</span>
          </span>
          <Button size="sm" variant="ghost" loading={opening === d.id} onClick={() => open(d.id)}>Open</Button>
        </li>
      ))}
    </ul>
  );
}

export function NotesPanel({ playerId, notes, canWrite }: { playerId: string; canWrite: boolean; notes: { id: string; note: string; created_at: string; author: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, start] = useTransition();
  return (
    <div>
      {canWrite && (
        <form
          className="space-y-2 border-b border-line p-5"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await addNote(playerId, text);
              if (r.ok) { setText(""); router.refresh(); } else toast.error(r.error);
            });
          }}
        >
          <label htmlFor="note" className="sr-only">Add a note</label>
          <Textarea id="note" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note for other administrators" rows={2} className="min-h-16" maxLength={2000} />
          <Button size="sm" type="submit" loading={busy} disabled={!text.trim()}>Add note</Button>
        </form>
      )}
      {notes.length ? (
        <ul className="divide-y divide-line">
          {notes.map((n) => (
            <li key={n.id} className="px-5 py-3 text-sm">
              <p className="whitespace-pre-line">{n.note}</p>
              <p className="mt-1 text-xs text-steel">{n.author}, {formatDateTime(n.created_at)}</p>
            </li>
          ))}
        </ul>
      ) : <p className="px-5 py-4 text-sm text-steel">No notes yet.</p>}
    </div>
  );
}
