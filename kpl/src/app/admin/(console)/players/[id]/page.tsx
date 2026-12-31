import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Badge, PAYMENT_TONE } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { getSiteSettings } from "@/lib/public-data";
import { label } from "@/lib/labels";
import { describeAction } from "@/lib/audit-labels";
import type { Player } from "@/lib/types";
import { PlayerControls, PlayerEditor, NotesPanel, DocumentList, PaymentPanel } from "./client";
import { signPaths } from "@/lib/storage";

export const metadata: Metadata = { title: "Player" };

type AdminPlayer = Player & {
  age: number | null; auction_status: string; team_name: string | null; team_price: number | null; category_name: string | null;
  acquisition: string | null; lot_status: string | null;
};

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin("view_players");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("admin_players").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as AdminPlayer;

  const [{ data: docs }, { data: notes }, { data: audit }, photos, proofs, settings] = await Promise.all([
    supabase.from("player_documents").select("id, doc_type, file_name, mime_type, size_bytes, created_at").eq("player_id", id).order("created_at"),
    supabase.from("player_notes").select("id, note, created_at, author_id").eq("player_id", id).order("created_at", { ascending: false }),
    can(ctx, "view_audit")
      ? supabase.from("audit_logs").select("id, action, actor_email, created_at").eq("entity_id", id).order("created_at", { ascending: false }).limit(20)
      : Promise.resolve({ data: null }),
    // Signed after the view_players check above; Supabase files with the administrator's own session.
    signPaths("player-photos", [p.photo_path], 900, supabase),
    signPaths("player-documents", [p.payment_proof_path], 900, supabase),
    getSiteSettings(),
  ]);

  // Resolve author names for notes (admin_profiles is readable for one's own row,
  // and for everyone by managers; fall back gracefully).
  const authorIds = [...new Set((notes ?? []).map((n) => n.author_id).filter(Boolean))];
  const { data: authors } = authorIds.length ? await supabase.from("admin_profiles").select("id, full_name").in("id", authorIds) : { data: [] };
  const who = (uid: string | null) => (uid ? (authors?.find((a) => a.id === uid)?.full_name ?? "An administrator") : "System");

  const review = can(ctx, "review_players");
  const photoUrl = p.photo_path ? photos[p.photo_path] : null;
  const proofUrl = p.payment_proof_path ? (proofs[p.payment_proof_path] ?? null) : null;

  return (
    <>
      <Link href="/admin/players" className="mb-4 inline-flex items-center gap-1.5 text-sm text-steel hover:text-paper">
        <ArrowLeft className="size-4" aria-hidden /> Player database
      </Link>
      <div className="flex flex-wrap items-start gap-6">
        {photoUrl ? (
          <a href={photoUrl} target="_blank" rel="noopener noreferrer" title="Open the photo full size" className="size-28 shrink-0 overflow-hidden rounded-2xl border border-line bg-night hover:border-gold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl} alt={`Photo of ${p.full_name}`} className="size-full object-cover" />
          </a>
        ) : (
          <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-night font-display text-4xl text-steel">{p.full_name.slice(0, 1)}</div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm text-steel tabular">{p.registration_id}</p>
          <h1 className="font-display text-5xl font-bold leading-none">{p.full_name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone={PAYMENT_TONE[p.payment_status] ?? "neutral"}>{label(p.payment_status)}</Badge>
            {p.auction_eligible && <Badge tone="gold">Auction-ready</Badge>}
            {p.is_archived && <Badge>Archived</Badge>}
            {p.team_name && <Badge tone="success">{p.team_name}{p.team_price ? `, ${formatMoney(p.team_price)}` : ""}</Badge>}
            <span className="text-sm text-steel">
              {[p.flat_number && `Flat ${p.flat_number}`, p.playing_role && label(p.playing_role), p.age !== null && `age ${p.age}`, label(p.source)].filter(Boolean).join(", ")}
            </span>
          </div>
        </div>
        <a href={`/api/admin/players/${p.id}/profile`} className={buttonClass("outline")} download>
          <Download className="size-4" aria-hidden /> Profile PDF
        </a>
      </div>

      {review && (
        <PlayerControls
          player={{ id: p.id, is_archived: p.is_archived, in_squad: Boolean(p.team_name) }}
          canDelete={can(ctx, "manage_settings")}
        />
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <Panel>
          <PanelHeader title="Player details" description={`Registered ${formatDateTime(p.created_at)}`} />
          <div className="p-5">
            {review ? (
              <PlayerEditor player={p} photoUrl={photoUrl} />
            ) : (
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[180px_1fr]">
                {([
                  ["Flat number", p.flat_number], ["Name on jersey", p.jersey_name], ["T-shirt size", p.tshirt_size],
                  ["Playing role", p.playing_role && label(p.playing_role)], ["Mobile", p.mobile],
                ] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-steel">{k}</dt><dd className="whitespace-pre-line">{v}</dd></div>
                ))}
              </dl>
            )}
          </div>
        </Panel>
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Registration fee" description="Check the UPI reference against the committee's bank account." />
            <PaymentPanel player={p} fee={settings.registration_fee} canReview={review} proofUrl={proofUrl} canDeleteProof={can(ctx, "manage_settings")} />
          </Panel>
          {Boolean(docs?.length) && (
            <Panel>
              <PanelHeader title="Documents" description="Private files. Links expire after one minute." />
              <DocumentList docs={docs ?? []} />
            </Panel>
          )}
          <Panel>
            <PanelHeader title="Internal notes" description="Visible to administrators only" />
            <NotesPanel playerId={p.id} canWrite={review} notes={(notes ?? []).map((n) => ({ id: n.id, note: n.note, created_at: n.created_at, author: who(n.author_id) }))} />
          </Panel>
          {audit && (
            <Panel>
              <PanelHeader title="Audit trail" />
              {audit.length ? (
                <ul className="divide-y divide-line">
                  {audit.map((a) => (
                    <li key={a.id} className="px-5 py-2.5 text-sm">
                      <p>{describeAction(a.action)}</p>
                      <p className="text-xs text-steel">{a.actor_email ?? "System"}, {formatDate(a.created_at, { hour: "numeric", minute: "2-digit" })}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-4 text-sm text-steel">Nothing recorded.</p>}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
