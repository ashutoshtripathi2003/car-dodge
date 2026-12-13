"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { formatDateTime } from "@/lib/format";
import { matchStatement, openPaymentProof, setPaymentStatus } from "../actions";

interface Match {
  id: string;
  registration_id: string;
  full_name: string;
  flat_number: string | null;
  payment_utr: string;
  amountOk: boolean;
}

/** Pull every 12-digit UPI reference out of a statement row, and whether the row holds the fee amount. */
function scanStatement(rows: string[][], fee: number) {
  const found: { utr: string; amountOk: boolean }[] = [];
  for (const row of rows) {
    const text = row.join(" | ");
    const utrs = [...new Set(text.match(/(?<!\d)\d{12}(?!\d)/g) ?? [])];
    if (!utrs.length) continue;
    const amountOk = row.some((cell) => {
      const n = Number(cell.replace(/[₹,\s]|INR|Rs\.?|Cr|CR|Dr|DR/g, ""));
      return Number.isFinite(n) && Math.abs(n - fee) < 0.005;
    });
    for (const utr of utrs) found.push({ utr, amountOk });
  }
  return found;
}

export function StatementMatcher({ fee }: { fee: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<{ file: string; scanned: number; matches: Match[] } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, start] = useTransition();

  async function read(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setResult(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/admin/import/parse", { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "The file could not be read.");
      const rows = scanStatement([json.headers, ...json.rows], fee);
      if (!rows.length) throw new Error("No 12-digit UPI reference numbers were found in this file. Check that it is the account statement.");
      const m = await matchStatement({ rows });
      if (!m.ok) throw new Error(m.error);
      setResult({ file: json.fileName, scanned: m.data!.scanned, matches: m.data!.matches });
      setChosen(new Set(m.data!.matches.filter((x) => x.amountOk).map((x) => x.id)));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  function verify() {
    if (!result) return;
    start(async () => {
      const res = await setPaymentStatus({ ids: [...chosen], status: "verified", note: `Matched with bank statement ${result.file}` });
      if (res.ok) {
        toast.success(res.message);
        setConfirm(false);
        setResult(null);
        router.refresh();
      } else toast.error(res.error);
    });
  }

  const toggle = (id: string) => setChosen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" loading={reading} onClick={() => input.current?.click()}>
          {!reading && <FileSpreadsheet className="size-4" aria-hidden />} Upload bank statement
        </Button>
        <span className="text-xs text-steel">.xlsx or .csv, up to 4 MB. The file is read and discarded; it is not stored.</span>
        <input ref={input} type="file" accept=".xlsx,.csv,text/csv" className="hidden" tabIndex={-1} onChange={(e) => read(e.target.files?.[0])} />
      </div>

      {result && (
        <div className="mt-5 space-y-4" aria-live="polite">
          <p className="text-sm text-mist">
            {result.file}: {result.scanned} UPI reference number{result.scanned === 1 ? "" : "s"} found,{" "}
            <span className="font-semibold text-paper">{result.matches.length} match{result.matches.length === 1 ? "es a registration" : " registrations"}</span> waiting for a check.
          </p>
          {result.matches.length > 0 && (
            <>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {result.matches.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                    <input
                      type="checkbox"
                      id={`match-${m.id}`}
                      checked={chosen.has(m.id)}
                      onChange={() => toggle(m.id)}
                      className="size-4 accent-[var(--color-gold)]"
                    />
                    <label htmlFor={`match-${m.id}`} className="min-w-0 flex-1 cursor-pointer">
                      <span className="font-medium">{m.full_name}</span>
                      <span className="ml-2 text-steel">{m.registration_id}{m.flat_number ? `, flat ${m.flat_number}` : ""}</span>
                    </label>
                    <span className="tabular text-mist">{m.payment_utr}</span>
                    {!m.amountOk && (
                      <span className="flex items-center gap-1 text-xs text-ember">
                        <AlertTriangle className="size-3.5" aria-hidden /> ₹{fee} not found on that line, check the amount
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <Button disabled={!chosen.size} onClick={() => setConfirm(true)}>
                Verify {chosen.size} payment{chosen.size === 1 ? "" : "s"}
              </Button>
            </>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={verify}
        busy={busy}
        title={`Verify ${chosen.size} payment${chosen.size === 1 ? "" : "s"}?`}
        description="These players' UPI reference numbers appear in the bank statement. They can then be approved."
        confirmLabel="Verify payments"
      />
    </div>
  );
}

type Row = {
  id: string;
  registration_id: string;
  full_name: string;
  flat_number: string | null;
  payment_utr: string | null;
  payment_amount: number | null;
  payment_proof_path: string | null;
  created_at: string;
};

export function PaymentQueue({ rows, fee, canReview }: { rows: Row[]; fee: number; canReview: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<{ status: "verified" | "rejected"; ids: string[] } | null>(null);
  const [busy, start] = useTransition();
  const [opening, setOpening] = useState<string | null>(null);
  const all = rows.length > 0 && rows.every((r) => selected.has(r.id));

  function run(note: string) {
    if (!pending) return;
    start(async () => {
      const res = await setPaymentStatus({ ids: pending.ids, status: pending.status, note: note || undefined });
      if (res.ok) {
        toast.success(res.message);
        setPending(null);
        setSelected(new Set());
        router.refresh();
      } else toast.error(res.error);
    });
  }
  async function proof(id: string) {
    setOpening(id);
    const res = await openPaymentProof(id);
    setOpening(null);
    if (res.ok && res.data) window.open(res.data, "_blank", "noopener,noreferrer");
    else if (!res.ok) toast.error(res.error);
  }
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <>
      {canReview && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-gold/30 bg-night-2 px-5 py-2.5" role="toolbar" aria-label="Payment actions">
          <span className="mr-2 text-sm font-semibold">{selected.size} selected</span>
          <Button size="sm" onClick={() => setPending({ status: "verified", ids: [...selected] })}>Verify payments</Button>
          <Button size="sm" variant="danger" onClick={() => setPending({ status: "rejected", ids: [...selected] })}>Not found</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-line text-left text-xs text-steel">
            <tr>
              {canReview && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} className="size-4 accent-[var(--color-gold)]" />
                </th>
              )}
              <th className="px-3 py-3 font-medium">UPI reference</th>
              <th className="px-3 py-3 font-medium">Player</th>
              <th className="px-3 py-3 font-medium">Flat</th>
              <th className="px-3 py-3 font-medium">Amount</th>
              <th className="px-3 py-3 font-medium">Submitted</th>
              <th className="px-3 py-3 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {rows.map((r) => (
              <tr key={r.id} className={selected.has(r.id) ? "bg-gold/[0.06]" : undefined}>
                {canReview && (
                  <td className="px-4 py-2.5">
                    <input type="checkbox" aria-label={`Select ${r.full_name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-[var(--color-gold)]" />
                  </td>
                )}
                <td className="px-3 py-2.5 font-display text-lg tracking-[0.06em] tabular">{r.payment_utr ?? "—"}</td>
                <td className="px-3 py-2.5">
                  <Link href={`/admin/players/${r.id}`} className="font-medium hover:text-gold-light">{r.full_name}</Link>
                  <span className="block text-xs text-steel tabular">{r.registration_id}</span>
                </td>
                <td className="px-3 py-2.5 text-mist">{r.flat_number ?? "—"}</td>
                <td className="px-3 py-2.5 tabular">₹{(r.payment_amount ?? fee).toLocaleString("en-IN")}</td>
                <td className="px-3 py-2.5 text-steel">{formatDateTime(r.created_at)}</td>
                <td className="px-3 py-2.5">
                  <div className="flex justify-end gap-1">
                    {r.payment_proof_path && (
                      <Button size="sm" variant="ghost" loading={opening === r.id} onClick={() => proof(r.id)} aria-label={`Open ${r.full_name}'s screenshot`}>
                        <FileText className="size-4" aria-hidden />
                      </Button>
                    )}
                    {canReview && (
                      <>
                        <Button size="sm" variant="subtle" onClick={() => setPending({ status: "verified", ids: [r.id] })}>Verify</Button>
                        <Button size="sm" variant="ghost" onClick={() => setPending({ status: "rejected", ids: [r.id] })}>Not found</Button>
                      </>
                    )}
                  </div>
                </td>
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
        requireReason={pending?.status === "rejected"}
        reasonLabel="Message for the player (shown on their status page)"
        title={
          pending?.status === "verified"
            ? `Verify ${pending.ids.length} payment${pending.ids.length === 1 ? "" : "s"}?`
            : `Mark ${pending?.ids.length ?? 0} payment${pending?.ids.length === 1 ? "" : "s"} as not found?`
        }
        description={
          pending?.status === "verified"
            ? "Only verify payments whose UPI reference you have found in the committee's bank account."
            : "For example: \"We could not find this UPI reference. Check the number in your payment app and contact the committee.\""
        }
        confirmLabel={pending?.status === "verified" ? "Verify" : "Not found"}
        tone={pending?.status === "rejected" ? "danger" : "gold"}
      />
    </>
  );
}
