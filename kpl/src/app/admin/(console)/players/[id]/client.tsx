"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Textarea } from "@/components/ui/field";
import { PlayerForm, type PlayerFormValues } from "@/components/admin/player-form";
import { PhotoUploader } from "@/components/admin/photo-uploader";
import { formatDateTime } from "@/lib/format";
import { label } from "@/lib/labels";
import type { Player } from "@/lib/types";
import {
  addNote, bulkSetArchived, deletePaymentScreenshots, deletePlayers, openDocument, setPaymentStatus, setPlayerPhoto, updatePlayer,
} from "../actions";

type Pending = { kind: "archive"; value: boolean } | { kind: "delete" } | null;

export function PlayerControls({ player, canDelete = false }: { player: { id: string; is_archived: boolean; in_squad: boolean }; canDelete?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending>(null);
  const [busy, start] = useTransition();

  function run() {
    if (!pending) return;
    start(async () => {
      const res = pending.kind === "archive" ? await bulkSetArchived({ ids: [player.id], archived: pending.value }) : await deletePlayers({ ids: [player.id] });
      if (res.ok && pending.kind === "delete") {
        toast.success(res.message);
        router.replace("/admin/players");
        return;
      }
      if (res.ok) {
        toast.success(res.message);
        setPending(null);
        router.refresh();
      } else toast.error(res.error);
    });
  }
  if (player.in_squad) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-night/60 p-3">
      <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "archive", value: !player.is_archived })}>
        {player.is_archived ? "Restore" : "Archive"}
      </Button>
      {canDelete && (
        <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setPending({ kind: "delete" })}>
          Delete permanently
        </Button>
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        confirmWord={pending?.kind === "delete" ? "DELETE" : undefined}
        title={pending?.kind === "delete" ? "Delete this player permanently?" : pending?.value ? "Archive this player?" : "Restore this player?"}
        description={
          pending?.kind === "delete" ? "Their registration, photo and payment screenshot are erased for good. This cannot be undone. To hide a player and keep the record, use Archive instead."
          : pending?.value ? "Archived players are hidden from lists and are left out of the auction."
          : "They come back to the player list, ready for the auction."
        }
        confirmLabel={pending?.kind === "delete" ? "Delete permanently" : pending?.value ? "Archive" : "Restore"}
        tone={pending?.kind === "delete" ? "danger" : "gold"}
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
  player, fee, canReview, proofUrl, canDeleteProof = false,
}: {
  player: Pick<Player, "id" | "payment_status" | "payment_utr" | "payment_amount" | "payment_proof_path" | "payment_note" | "payment_verified_at">;
  fee: number;
  canReview: boolean;
  /** Signed link to the payment screenshot, if there is one. */
  proofUrl: string | null;
  /** Owner only: delete the screenshot once the payment is checked. */
  canDeleteProof?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<PaymentAction | null>(null);
  const [busy, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const checked = player.payment_status === "verified" || player.payment_status === "offline";

  function removeProof() {
    start(async () => {
      const res = await deletePaymentScreenshots({ ids: [player.id] });
      if (res.ok) {
        toast.success(res.message);
        setDeleting(false);
        router.refresh();
      } else toast.error(res.error);
    });
  }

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
      <div>
        <p className="mb-2 text-sm text-steel">Payment screenshot</p>
        {player.payment_proof_path ? (
          <>
            <ProofPreview url={proofUrl} name="the payment screenshot" path={player.payment_proof_path} />
            {canDeleteProof && (
              checked ? (
                <Button size="sm" variant="ghost" className="mt-2 text-danger" onClick={() => setDeleting(true)}>
                  <Trash2 className="size-4" aria-hidden /> Delete screenshot
                </Button>
              ) : (
                <p className="mt-2 text-xs text-steel">You can delete the screenshot after the payment is marked received or paid offline.</p>
              )
            )}
          </>
        ) : (
          <p className="text-sm text-mist">{checked ? "No screenshot is kept." : "The player did not upload one."}</p>
        )}
      </div>
      {player.payment_status === "pending" && (
        <p className="rounded-lg border border-line bg-ink/50 p-3 text-sm text-mist">
          Look for UPI reference {player.payment_utr} and ₹{amount.toLocaleString("en-IN")} in the committee&rsquo;s bank or UPI app. If it is there, verify it. If it is not, or the amount is wrong, mark an issue and say what is wrong.
        </p>
      )}
      {canReview && (
        <div className="flex flex-wrap gap-2">
          {options.map((s) => (
            <Button key={s} size="sm" variant={s === "verified" ? "gold" : s === "rejected" ? "danger" : "subtle"} onClick={() => setPending(s)}>
              {s === "verified" ? "Payment received" : s === "rejected" ? "There is an issue" : "Mark paid offline"}
            </Button>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        requireReason={pending === "rejected"}
        reasonLabel={pending === "rejected" ? "What is the issue?" : "Note (optional)"}
        title={pending === "verified" ? "Mark this payment as received?" : pending === "rejected" ? "Mark an issue with this payment?" : "Mark as paid offline?"}
        description={
          pending === "verified" ? `Do this after you have seen UPI reference ${player.payment_utr ?? ""} for ₹${amount.toLocaleString("en-IN")} in the bank account.`
          : pending === "rejected" ? "For example: \"Reference not in the bank statement\" or \"Paid ₹300, ₹50 short\". The player stays registered and in the auction."
          : "Use this when the player paid in cash or by another method the committee has received."
        }
        confirmLabel={pending === "verified" ? "Payment received" : pending === "rejected" ? "Save issue" : "Mark paid offline"}
        tone={pending === "rejected" ? "danger" : "gold"}
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={removeProof}
        busy={busy}
        title="Delete the payment screenshot?"
        description="The screenshot is deleted from storage for good. The payment status and UPI reference number stay on the record."
        confirmLabel="Delete screenshot"
        tone="danger"
      />
    </div>
  );
}

/** A photo or screenshot shown in place, opening full size in a new tab. PDFs get a link instead. */
export function ProofPreview({ url, path, name, className }: { url: string | null; path: string; name: string; className?: string }) {
  if (!url) return <p className="text-sm text-danger">The file could not be loaded. Refresh the page.</p>;
  if (/\.pdf$/i.test(path)) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-gold-light hover:underline">
        <FileText className="size-4" aria-hidden /> Open {name} (PDF)
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className ?? "block w-fit overflow-hidden rounded-lg border border-line hover:border-gold"} title={`Open ${name} full size`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={`Open ${name} full size`} className="max-h-96 w-auto object-contain" />
    </a>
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
