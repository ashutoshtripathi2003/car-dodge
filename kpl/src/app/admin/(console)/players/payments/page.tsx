import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { can, requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSiteSettings } from "@/lib/public-data";
import { signPaths } from "@/lib/storage";
import { PageHeader, Panel, PanelHeader, EmptyState } from "@/components/ui/misc";
import { PaymentQueue, StatementMatcher } from "./client";

export const metadata: Metadata = { title: "Check payments" };

const VIEWS = {
  pending: { tab: "Waiting for a check", empty: "No payments to check. New registrations appear here." },
  rejected: { tab: "Issues", empty: "No payment issues." },
  verified: { tab: "Received", empty: "No payments marked as received yet." },
  offline: { tab: "Paid offline", empty: "No offline payments." },
  all: { tab: "Everyone", empty: "No players registered yet." },
} as const;
type View = keyof typeof VIEWS;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await requireAdmin("view_players");
  const { show } = await searchParams;
  const view: View = show && show in VIEWS ? (show as View) : "pending";
  const supabase = await createClient();
  const count = (status: string) =>
    supabase.from("players").select("id", { count: "exact", head: true }).eq("payment_status", status).eq("is_archived", false);

  let list = supabase
    .from("players")
    .select("id, registration_id, full_name, flat_number, mobile, photo_path, payment_status, payment_utr, payment_amount, payment_proof_path, payment_note, created_at")
    .eq("is_archived", false)
    .order("created_at", { ascending: true })
    .limit(500);
  if (view !== "all") list = list.eq("payment_status", view);

  const [settings, { data: rows }, pendingCount, verified, offline, rejected] = await Promise.all([
    getSiteSettings(),
    list,
    count("pending"),
    count("verified"),
    count("offline"),
    count("rejected"),
  ]);
  // Signed after the view_players check above, with the administrator's own session. Links last 15 minutes.
  const [photos, proofs] = await Promise.all([
    signPaths("player-photos", (rows ?? []).map((r) => r.photo_path), 900, supabase),
    signPaths("player-documents", (rows ?? []).map((r) => r.payment_proof_path), 900, supabase),
  ]);
  const review = can(ctx, "review_players");
  const fee = settings.registration_fee;
  const waiting = pendingCount.count ?? 0;
  const counts: Record<View, number> = {
    pending: waiting, verified: verified.count ?? 0, offline: offline.count ?? 0, rejected: rejected.count ?? 0,
    all: waiting + (verified.count ?? 0) + (offline.count ?? 0) + (rejected.count ?? 0),
  };

  const stats: [string, number, string][] = [
    ["Waiting for a check", waiting, `₹${(waiting * fee).toLocaleString("en-IN")} expected`],
    ["Received", counts.verified, "Found in the bank account"],
    ["Paid offline", counts.offline, "Cash or other"],
    ["Issues", counts.rejected, "Reference not found or wrong amount"],
  ];

  return (
    <>
      <Link href="/admin/players" className="mb-4 inline-flex items-center gap-1.5 text-sm text-steel hover:text-paper">
        <ArrowLeft className="size-4" aria-hidden /> Player database
      </Link>
      <PageHeader
        title="Check payments"
        description={`Players pay ₹${fee.toLocaleString("en-IN")} by UPI and give the 12-digit UPI reference number. Check each one against the committee's bank account. Every player is registered and auction-ready whatever their payment shows; this page is only for keeping the money straight.`}
      />
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([k, v, sub]) => (
          <div key={k} className="rounded-xl border border-line bg-night/60 px-5 py-4">
            <dt className="text-sm text-steel">{k}</dt>
            <dd className="mt-1 font-display text-4xl font-bold tabular">{v}</dd>
            {sub && <dd className="text-xs text-steel">{sub}</dd>}
          </div>
        ))}
      </dl>

      {review && (
        <Panel className="mt-6">
          <PanelHeader
            title="Match a bank statement"
            description="Download the statement for the committee's account from net banking as Excel (.xlsx) or CSV, then upload it here. Every 12-digit UPI reference in the file is compared with the registrations waiting for a check. Nothing changes until you confirm."
          />
          <StatementMatcher fee={fee} />
        </Panel>
      )}

      <Panel className="mt-6 overflow-hidden">
        <nav aria-label="Payment status" className="flex flex-wrap gap-1 border-b border-line px-3 pt-3">
          {(Object.keys(VIEWS) as View[]).map((k) => (
            <Link
              key={k}
              href={k === "pending" ? "/admin/players/payments" : `/admin/players/payments?show=${k}`}
              aria-current={k === view ? "page" : undefined}
              className={
                k === view
                  ? "rounded-t-lg border border-b-0 border-line bg-night-2 px-4 py-2 text-sm font-semibold text-paper"
                  : "rounded-t-lg px-4 py-2 text-sm text-steel hover:text-paper"
              }
            >
              {VIEWS[k].tab} <span className="tabular text-steel">{counts[k]}</span>
            </Link>
          ))}
        </nav>
        <PanelHeader
          title={VIEWS[view].tab}
          description={`${counts[view] > 500 ? "Showing the oldest 500. " : ""}Click a photo or screenshot to see it full size.`}
        />
        {rows?.length ? (
          <PaymentQueue
            rows={rows.map((r) => ({
              ...r,
              photo_url: r.photo_path ? (photos[r.photo_path] ?? null) : null,
              proof_url: r.payment_proof_path ? (proofs[r.payment_proof_path] ?? null) : null,
            }))}
            fee={fee}
            canReview={review}
            canDeleteProof={can(ctx, "manage_settings")}
          />
        ) : (
          <EmptyState title={VIEWS[view].empty} />
        )}
      </Panel>
    </>
  );
}
