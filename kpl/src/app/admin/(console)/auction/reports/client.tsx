"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/components/ui/cn";
import { reverseSale } from "../actions";

const REPORTS = [
  ["results", "Full results", "Every player in the pool with their outcome"],
  ["sold", "Sold players", "Who went where, and for how much"],
  ["unsold", "Unsold players", "Unsold and withdrawn players"],
  ["teams", "Team squads", "Each team's full squad, one sheet per team"],
  ["expenditure", "Team expenditure", "Purse, spend and biggest buy per team"],
  ["bids", "Bid history", "Every bid, including cancelled ones"],
] as const;

export function ExportMenu({ auctionId, team, compact }: { auctionId: string; team?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const url = (report: string, format: string) => `/api/admin/auction/export?${new URLSearchParams({ auction: auctionId, report, format, ...(team ? { team } : {}) })}`;
  if (team) {
    return (
      <div className="flex gap-1">
        {["pdf", "xlsx"].map((f) => <a key={f} href={url("teams", f)} className="rounded-md px-2 py-1 text-xs text-mist hover:bg-white/5" aria-label={`Download squad as ${f.toUpperCase()}`}>{compact && f === "pdf" && <Download className="mr-1 inline size-3.5" aria-hidden />}{f.toUpperCase()}</a>)}
      </div>
    );
  }
  return (
    <>
      <Button variant="subtle" onClick={() => setOpen(true)}><Download className="size-4" aria-hidden /> Export reports</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Export auction reports" size="lg">
        <ul className="divide-y divide-line/60">
          {REPORTS.map(([k, l, d]) => (
            <li key={k} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1"><p className="font-medium">{l}</p><p className="text-xs text-steel">{d}</p></div>
              <div className="flex gap-1.5">
                {["pdf", "xlsx", "csv"].map((f) => <a key={f} href={url(k, f)} className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-mist hover:border-gold hover:text-gold-light">{f.toUpperCase()}</a>)}
              </div>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}

export function ResultsFilter({ value, counts, hrefs }: { value: string; counts: Record<string, number>; hrefs: Record<string, string> }) {
  const names: Record<string, string> = { "": "All", sold: "Sold", unsold: "Unsold", withdrawn: "Withdrawn", queued: "Still to auction" };
  return (
    <nav className="flex flex-wrap gap-1 border-b border-line px-4 py-2" aria-label="Filter results">
      {Object.keys(names).map((k) => (
        <Link key={k} href={hrefs[k]} aria-current={value === k ? "true" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm", value === k ? "bg-gold/15 text-gold-light" : "text-steel hover:text-mist")}>
          {names[k]} <span className="tabular">{counts[k]}</span>
        </Link>
      ))}
    </nav>
  );
}

export function ReverseSaleButton({ lotId, player, team, price }: { lotId: string; player: string; team: string; price: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Reverse sale</Button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} tone="danger" requireReason reasonLabel="Reason (at least 5 characters, kept in the audit log)" busy={busy}
        title={`Reverse the sale of ${player}?`} confirmLabel="Reverse sale"
        description={`${price} goes back to ${team}'s purse and ${player} leaves the squad. They return to the pool as unsold and can be auctioned again.`}
        onConfirm={(reason) => start(async () => {
          const r = await reverseSale(lotId, reason);
          if (r.ok) { toast.success(r.message); setOpen(false); router.refresh(); } else toast.error(r.error);
        })} />
    </>
  );
}
