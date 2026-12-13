"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImportWizard, type ImportField, type RowCheck } from "@/components/admin/import-wizard";
import { Checkbox, Field, Select } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { normFlat, normJersey, normRole, normSize, normUtr } from "@/lib/import-normalize";
import { label, REGISTRATION_STATUSES } from "@/lib/labels";
import { importPlayers, type ImportResult, type ImportRow } from "./actions";

const FIELDS: ImportField[] = [
  { key: "registration_id", label: "Registration ID", synonyms: ["registration id", "reg id", "player id", "registration no", "reg no", "id"] },
  { key: "full_name", label: "Full name", required: true, synonyms: ["full name", "player name", "name"] },
  { key: "flat_number", label: "Flat number", required: true, synonyms: ["flat number", "flat no", "flat", "house no", "house number", "unit"] },
  { key: "jersey_name", label: "Name on jersey", synonyms: ["name on jersey", "jersey name", "name to be printed", "print name", "jersey"] },
  { key: "tshirt_size", label: "T-shirt size", synonyms: ["t-shirt size", "tshirt size", "size", "jersey size", "shirt size"] },
  { key: "playing_role", label: "Playing role", synonyms: ["role", "playing role", "player role", "speciality"] },
  { key: "payment_utr", label: "UPI reference (UTR)", synonyms: ["utr", "upi reference", "utr number", "transaction id", "upi ref", "reference"] },
];

function check(raw: Record<string, string>): RowCheck<ImportRow> {
  const errors: string[] = [];
  const name = raw.full_name.replace(/\s+/g, " ").trim();
  const flat = normFlat(raw.flat_number);
  const jersey = normJersey(raw.jersey_name);
  const size = normSize(raw.tshirt_size);
  const role = normRole(raw.playing_role);
  const utr = normUtr(raw.payment_utr);
  const reg = raw.registration_id.trim().toUpperCase() || null;
  if (name.length < 2) errors.push("Name missing");
  if (!flat) errors.push(raw.flat_number ? `Flat "${raw.flat_number}" has characters that are not allowed` : "Flat number missing");
  if (raw.jersey_name.trim() && !jersey) errors.push(`Jersey name "${raw.jersey_name}" must be letters only, up to 15`);
  if (raw.tshirt_size.trim() && !size) errors.push(`Size "${raw.tshirt_size}" not recognised (XS to 5XL)`);
  if (raw.playing_role.trim() && !role) errors.push(`Role "${raw.playing_role}" not recognised`);
  if (raw.payment_utr.trim() && !utr) errors.push(`UPI reference "${raw.payment_utr}" is not 12 digits`);
  if (reg && !/^[A-Z0-9]{2,10}-\d{3,6}$/.test(reg)) errors.push(`Registration ID "${reg}" has the wrong format`);
  if (errors.length) return { errors };
  return {
    errors: [],
    value: {
      registration_id: reg, full_name: name, flat_number: flat!, jersey_name: jersey,
      tshirt_size: size, playing_role: role as ImportRow["playing_role"], payment_utr: utr,
    },
  };
}

export function PlayerImport() {
  const router = useRouter();
  const [status, setStatus] = useState("approved");
  const [eligible, setEligible] = useState(false);
  const [update, setUpdate] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  if (result) {
    return (
      <div role="status" className="space-y-4">
        <h2 className="font-display text-3xl font-bold">Import finished</h2>
        <p className="text-mist">{result.created} added, {result.updated} updated, {result.skipped} skipped of {result.total} rows.</p>
        {result.errors.length > 0 && (
          <ul className="max-h-64 overflow-auto rounded-xl border border-line text-sm">
            {result.errors.map((e, i) => <li key={i} className="border-b border-line/60 px-4 py-2"><span className="text-steel">Imported row {e.row}:</span> {e.error}</li>)}
          </ul>
        )}
        <div className="flex gap-3">
          <Link href="/admin/players?source=import" className={buttonClass("gold")}>View imported players</Link>
          <button className={buttonClass("ghost")} onClick={() => setResult(null)}>Import another file</button>
        </div>
      </div>
    );
  }
  return (
    <ImportWizard<ImportRow>
      fields={FIELDS}
      check={check}
      describe={(v) => <><span className="font-medium">{v.full_name}</span> <span className="text-steel">Flat {v.flat_number}{v.tshirt_size ? `, ${v.tshirt_size}` : ""}{v.payment_utr ? `, UTR ${v.payment_utr}` : ", paid offline"}</span></>}
      options={
        <section className="flex flex-wrap items-end gap-6 rounded-xl border border-line bg-night/40 p-4">
          <Field label="Status for new players" htmlFor="imp-status" className="w-52">
            <Select id="imp-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {REGISTRATION_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </Select>
          </Field>
          <Checkbox id="imp-eligible" checked={eligible && status === "approved"} disabled={status !== "approved"} onChange={(e) => setEligible(e.target.checked)} label="Mark imported players auction-eligible" />
          <Checkbox id="imp-update" checked={update} onChange={(e) => setUpdate(e.target.checked)} label="Update players who are already registered" description="Otherwise matches are skipped" />
          <p className="basis-full text-xs text-steel">Rows without a UPI reference are recorded as paid offline. Rows with one wait on the payments page until you verify them.</p>
        </section>
      }
      onImport={async (fileName, rows) => {
        const res = await importPlayers({ fileName, rows, status, markEligible: eligible, updateExisting: update });
        if (!res.ok) return void toast.error(res.error);
        setResult(res.data!);
        toast.success("Import complete.");
        router.refresh();
      }}
    />
  );
}
