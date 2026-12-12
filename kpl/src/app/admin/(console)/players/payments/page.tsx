import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { can, requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSiteSettings } from "@/lib/public-data";
import { PageHeader, Panel, PanelHeader, EmptyState } from "@/components/ui/misc";
import { PaymentQueue, StatementMatcher } from "./client";

export const metadata: Metadata = { title: "Check payments" };

export default async function PaymentsPage() {
  const ctx = await requireAdmin("view_players");
  const supabase = await createClient();
  const count = (status: string) =>
    supabase.from("players").select("id", { count: "exact", head: true }).eq("payment_status", status).eq("is_archived", false);

  const [settings, { data: pending }, pendingCount, verified, offline, rejected] = await Promise.all([
    getSiteSettings(),
    supabase
      .from("players")
      .select("id, registration_id, full_name, flat_number, payment_utr, payment_amount, payment_proof_path, created_at")
      .eq("payment_status", "pending")
      .eq("is_archived", false)
      .order("created_at", { ascending: true })
      .limit(500),
    count("pending"),
    count("verified"),
    count("offline"),
    count("rejected"),
  ]);
  const review = can(ctx, "review_players");
  const fee = settings.registration_fee;
  const waiting = pendingCount.count ?? 0;

  const stats: [string, number, string][] = [
    ["Waiting for a check", waiting, `₹${(waiting * fee).toLocaleString("en-IN")} expected`],
    ["Verified with the bank", verified.count ?? 0, ""],
    ["Paid offline", offline.count ?? 0, ""],
    ["Not found", rejected.count ?? 0, ""],
  ];

  return (
    <>
      <Link href="/admin/players" className="mb-4 inline-flex items-center gap-1.5 text-sm text-steel hover:text-paper">
        <ArrowLeft className="size-4" aria-hidden /> Player database
      </Link>
      <PageHeader
        title="Check payments"
        description={`Players pay ₹${fee.toLocaleString("en-IN")} by UPI and give the 12-digit UPI reference number. Verify each number against the committee's bank account before approving the player.`}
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
        <PanelHeader title="Waiting for a check" description={waiting > 500 ? "Showing the oldest 500." : "Oldest first."} />
        {pending?.length ? (
          <PaymentQueue rows={pending} fee={fee} canReview={review} />
        ) : (
          <EmptyState title="No payments to check">New registrations appear here until their payment is verified.</EmptyState>
        )}
      </Panel>
    </>
  );
}
