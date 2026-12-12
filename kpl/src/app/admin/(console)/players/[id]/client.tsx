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
import { addNote, bulkSetArchived, bulkSetEligibility, openDocument, setPlayerPhoto, setPlayerStatus, updatePlayer } from "../actions";

type Pending = { kind: "status"; status: string } | { kind: "eligible"; value: boolean } | { kind: "archive"; value: boolean } | null;

export function PlayerControls({ player }: { player: { id: string; status: string; auction_eligible: boolean; is_archived: boolean; in_squad: boolean } }) {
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
        : await bulkSetArchived({ ids: [player.id], archived: pending.value });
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
            <Button key={s} size="sm" variant={s === "approved" ? "gold" : s === "rejected" ? "danger" : "subtle"} onClick={() => setPending({ kind: "status", status: s })}>
              {s === "approved" ? "Approve" : s === "rejected" ? "Reject" : s === "incomplete" ? "Mark incomplete" : "Move to review"}
            </Button>
          ))}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden />
          {player.status === "approved" && !player.is_archived && (
            <Button size="sm" variant="subtle" onClick={() => setPending({ kind: "eligible", value: !player.auction_eligible })}>
              {player.auction_eligible ? "Remove auction eligibility" : "Mark auction-eligible"}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "archive", value: !player.is_archived })}>
            {player.is_archived ? "Restore" : "Archive"}
          </Button>
        </>
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        requireReason={needsReason}
        reasonLabel="Note for the player (shown on their status page)"
        title={pending?.kind === "status" ? `Set status to ${label(pending.status)}?` : pending?.kind === "eligible" ? (pending.value ? "Mark this player auction-eligible?" : "Remove auction eligibility?") : pending?.value ? "Archive this player?" : "Restore this player?"}
        description={pending?.kind === "archive" && pending.value ? "Archived players are hidden from lists and lose auction eligibility." : undefined}
        confirmLabel={pending?.kind === "status" ? `Set to ${label(pending.status)}` : pending?.kind === "eligible" ? (pending.value ? "Mark eligible" : "Remove") : pending?.value ? "Archive" : "Restore"}
        tone={pending?.kind === "status" && pending.status === "rejected" ? "danger" : "gold"}
      />
    </div>
  );
}

export function PlayerEditor({ player, photoUrl, actionPhotoUrl }: { player: Player; photoUrl: string | null; actionPhotoUrl: string | null }) {
  const initial: PlayerFormValues = {
    full_name: player.full_name, date_of_birth: player.date_of_birth, gender: player.gender ?? "", mobile: player.mobile,
    whatsapp: player.whatsapp ?? "", email: player.email ?? "", city: player.city, address: player.address ?? "",
    playing_role: player.playing_role, batting_style: player.batting_style, bowling_style: player.bowling_style,
    experience_years: player.experience_years?.toString() ?? "", skill_level: player.skill_level, preferred_position: player.preferred_position ?? "",
    experience_summary: player.experience_summary ?? "", previous_tournaments: player.previous_tournaments ?? "", achievements: player.achievements ?? "",
    status: player.status,
  };
  return (
    <PlayerForm
      initial={initial}
      submitLabel="Save changes"
      onSubmit={(v) => updatePlayer(player.id, v)}
      before={
        <div className="flex flex-wrap gap-8">
          <div>
            <p className="mb-2 text-sm font-medium text-mist">Profile photo</p>
            <PhotoUploader url={photoUrl} onUploaded={async (path) => { const r = await setPlayerPhoto(player.id, path, "photo"); if (r.ok) toast.success(r.message); else toast.error(r.error); }} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-mist">Action photo</p>
            <PhotoUploader url={actionPhotoUrl} label="Upload action photo" onUploaded={async (path) => { const r = await setPlayerPhoto(player.id, path, "action_photo"); if (r.ok) toast.success(r.message); else toast.error(r.error); }} />
          </div>
        </div>
      }
    />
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
