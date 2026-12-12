import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Auction display", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Full-screen layout for the projector: no console chrome, admin session required. */
export default async function DisplayLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin(["run_auction", "manage_pool", "view_auction_reports"]);
  return <div className="min-h-dvh overflow-hidden bg-ink text-paper">{children}</div>;
}
