"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Badge, PAYMENT_TONE } from "@/components/ui/badge";
import { label } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import { deletePaymentScreenshots, matchStatement, setPaymentStatus } from "../actions";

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
                Mark {chosen.size} payment{chosen.size === 1 ? "" : "s"} received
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
        title={`Mark ${chosen.size} payment${chosen.size === 1 ? "" : "s"} as received?`}
        description="These players' UPI reference numbers appear in the bank statement."
        confirmLabel="Payments received"
      />
    </div>
  );
}

type Row = {
  id: string;
  registration_id: string;
  full_name: string;
  flat_number: string | null;
  mobile: string | null;
  photo_url: string | null;
  payment_status: string;
  payment_utr: string | null;
  payment_amount: number | null;
  payment_proof_path: string | null;
  proof_url: string | null;
  payment_note: string | null;
  created_at: string;
};

type Action = "verified" | "rejected" | "offline";

export function PaymentQueue({ rows, fee, canReview, canDeleteProof = false }: { rows: Row[]; fee: number; canReview: boolean; canDeleteProof?: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<{ status: Action; ids: string[] } | null>(null);
  const [busy, start] = useTransition();
  const [viewing, setViewing] = useState<{ title: string; url: string; pdf: boolean } | null>(null);
  const all = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const [deleting, setDeleting] = useState(false);
  // Screenshots of the selected payments that are already checked.
  const deletable = rows.filter((r) => selected.has(r.id) && r.payment_proof_path && (r.payment_status === "verified" || r.payment_status === "offline"));

  function removeProofs() {
    start(async () => {
      const res = await deletePaymentScreenshots({ ids: deletable.map((r) => r.id) });
      if (res.ok) {
        toast.success(res.message);
        setDeleting(false);
        setSelected(new Set());
        router.refresh();
      } else toast.error(res.error);
    });
  }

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
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const n = pending?.ids.length ?? 0;
  const plural = n === 1 ? "" : "s";

  return (
    <>
      {canReview && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-gold/30 bg-night-2 px-5 py-2.5" role="toolbar" aria-label="Payment actions">
          <span className="mr-2 text-sm font-semibold">{selected.size} selected</span>
          <Button size="sm" onClick={() => setPending({ status: "verified", ids: [...selected] })}>Payment received</Button>
          <Button size="sm" variant="danger" onClick={() => setPending({ status: "rejected", ids: [...selected] })}>There is an issue</Button>
          {canDeleteProof && deletable.length > 0 && (
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDeleting(true)}>
              Delete {deletable.length} screenshot{deletable.length === 1 ? "" : "s"}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={removeProofs}
        busy={busy}
        title={`Delete ${deletable.length} payment screenshot${deletable.length === 1 ? "" : "s"}?`}
        description="Only screenshots of payments marked received or paid offline are deleted, from storage, for good. The payment status and UPI reference numbers stay on the records."
        confirmLabel="Delete screenshots"
        tone="danger"
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="border-b border-line text-left text-xs text-steel">
            <tr>
              {canReview && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} className="size-4 accent-[var(--color-gold)]" />
                </th>
              )}
              <th className="px-3 py-3 font-medium">Player</th>
              <th className="px-3 py-3 font-medium">UPI reference</th>
              <th className="px-3 py-3 font-medium">Amount</th>
              <th className="px-3 py-3 font-medium">Screenshot</th>
              <th className="px-3 py-3 font-medium">Payment</th>
              <th className="px-3 py-3 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {rows.map((r) => {
              const proofIsPdf = Boolean(r.payment_proof_path && /\.pdf$/i.test(r.payment_proof_path));
              return (
                <tr key={r.id} className={selected.has(r.id) ? "bg-gold/[0.06]" : undefined}>
                  {canReview && (
                    <td className="px-4 py-3">
                      <input type="checkbox" aria-label={`Select ${r.full_name}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-[var(--color-gold)]" />
                    </td>
                  )}
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      {r.photo_url ? (
                        <button
                          type="button"
                          onClick={() => setViewing({ title: `Photo of ${r.full_name}`, url: r.photo_url!, pdf: false })}
                          className="size-12 shrink-0 overflow-hidden rounded-lg border border-line hover:border-gold"
                          aria-label={`See ${r.full_name}'s photo`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={r.photo_url} alt="" className="size-full object-cover" />
                        </button>
                      ) : (
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg border border-line bg-night font-display text-xl text-steel" title="No photo">
                          {r.full_name.slice(0, 1)}
                        </span>
                      )}
                      <span className="min-w-0">
                        <Link href={`/admin/players/${r.id}`} className="font-medium hover:text-gold-light">{r.full_name}</Link>
                        <span className="block text-xs text-steel tabular">
                          {r.registration_id}{r.flat_number ? `, flat ${r.flat_number}` : ""}{r.mobile ? `, ${r.mobile}` : ""}
                        </span>
                        <span className="block text-xs text-steel">{formatDateTime(r.created_at)}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 font-display text-lg tracking-[0.06em] tabular">{r.payment_utr ?? "—"}</td>
                  <td className="px-3 py-3 tabular">₹{(r.payment_amount ?? fee).toLocaleString("en-IN")}</td>
                  <td className="px-3 py-3">
                    {!r.payment_proof_path ? (
                      <span className="text-xs text-steel">None uploaded</span>
                    ) : !r.proof_url ? (
                      <span className="text-xs text-danger">Could not load</span>
                    ) : proofIsPdf ? (
                      <a href={r.proof_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-gold-light hover:underline">
                        <FileText className="size-4" aria-hidden /> Open PDF
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setViewing({ title: `${r.full_name}'s payment screenshot`, url: r.proof_url!, pdf: false })}
                        className="block h-16 w-12 overflow-hidden rounded-md border border-line hover:border-gold"
                        aria-label={`See ${r.full_name}'s payment screenshot`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r.proof_url} alt="" className="size-full object-cover object-top" />
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={PAYMENT_TONE[r.payment_status] ?? "neutral"}>{label(r.payment_status)}</Badge>
                    {r.payment_note && <span className="mt-1 block max-w-56 text-xs text-mist">{r.payment_note}</span>}
                  </td>
                  <td className="px-3 py-3">
                    {canReview && (
                      <div className="flex justify-end gap-1">
                        {r.payment_status !== "verified" && (
                          <Button size="sm" variant="subtle" onClick={() => setPending({ status: "verified", ids: [r.id] })}>Received</Button>
                        )}
                        {r.payment_status !== "rejected" && (
                          <Button size="sm" variant="ghost" onClick={() => setPending({ status: "rejected", ids: [r.id] })}>Issue</Button>
                        )}
                        {r.payment_status !== "offline" && !r.payment_utr && (
                          <Button size="sm" variant="ghost" onClick={() => setPending({ status: "offline", ids: [r.id] })}>Paid offline</Button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Dialog open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.title ?? ""} size="lg">
        {viewing && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewing.url} alt={viewing.title} className="mx-auto max-h-[70vh] w-auto rounded-lg object-contain" />
            <a href={viewing.url} target="_blank" rel="noopener noreferrer" className="inline-block text-sm text-gold-light hover:underline">
              Open full size in a new tab
            </a>
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        onConfirm={run}
        busy={busy}
        requireReason={pending?.status === "rejected"}
        reasonLabel="What is the issue?"
        title={
          pending?.status === "verified" ? `Mark ${n} payment${plural} as received?`
          : pending?.status === "rejected" ? `Mark an issue with ${n} payment${plural}?`
          : `Mark ${n} payment${plural} as paid offline?`
        }
        description={
          pending?.status === "verified" ? "Do this once you have found the UPI reference and the right amount in the committee's bank account."
          : pending?.status === "rejected" ? "For example: \"Reference not in the bank statement\" or \"Paid ₹300, ₹50 short\". The player stays registered and in the auction; this is a note for the committee."
          : "Use this when the player paid in cash or another way the committee has received."
        }
        confirmLabel={pending?.status === "verified" ? "Payment received" : pending?.status === "rejected" ? "Save issue" : "Paid offline"}
        tone={pending?.status === "rejected" ? "danger" : "gold"}
      />
    </>
  );
}
