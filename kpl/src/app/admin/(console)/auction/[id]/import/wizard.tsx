"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImportWizard, type ImportField, type RowCheck } from "@/components/admin/import-wizard";
import { buttonClass } from "@/components/ui/button";
import { Panel } from "@/components/ui/misc";
import { normInt } from "@/lib/import-normalize";
import { importPool, type PoolImportRow } from "../../actions";

const FIELDS: ImportField[] = [
  { key: "registration_id", label: "Registration ID", required: true, synonyms: ["registration id", "reg id", "player id", "registration no", "reg no", "id"] },
  { key: "category", label: "Category", synonyms: ["category", "set", "group", "pool", "grade"] },
  { key: "base_price", label: "Base price", synonyms: ["base price", "base", "price", "reserve", "starting price"] },
];

export function PoolImport({ auctionId, categories }: { auctionId: string; categories: string[] }) {
  const router = useRouter();
  const [result, setResult] = useState<{ added: number; problems: string[] } | null>(null);
  const known = new Set(categories.map((c) => c.toLowerCase()));

  const check = (raw: Record<string, string>): RowCheck<PoolImportRow> => {
    const errors: string[] = [];
    const reg = raw.registration_id.trim().toUpperCase();
    const category = raw.category.trim() || null;
    const price = raw.base_price.replace(/[₹,\s]/g, "");
    const base = price ? normInt(price) : null;
    if (!/^[A-Z0-9]{2,10}-\d{3,6}$/.test(reg)) errors.push(reg ? `Registration ID "${reg}" has the wrong format` : "Registration ID missing");
    if (category && !known.has(category.toLowerCase())) errors.push(`Category "${category}" does not exist. Add it on the Auctions page first.`);
    if (price && (base === null || base < 0)) errors.push(`Base price "${raw.base_price}" is not a number`);
    return errors.length ? { errors } : { errors: [], value: { registration_id: reg, category, base_price: base } };
  };

  if (result) {
    return (
      <Panel className="p-6" >
        <div role="status">
          <h2 className="font-display text-2xl">Import finished</h2>
          <p className="mt-2 text-mist">{result.added} player{result.added === 1 ? "" : "s"} added to the pool.</p>
          {result.problems.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{result.problems.length} row{result.problems.length === 1 ? " was" : "s were"} skipped</p>
              <ul className="mt-2 max-h-64 list-disc space-y-1 overflow-auto pl-5 text-sm text-steel">{result.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          <div className="mt-6 flex gap-2">
            <Link className={buttonClass("gold")} href={`/admin/auction/${auctionId}`}>View the pool</Link>
            <button className={buttonClass("ghost")} onClick={() => setResult(null)}>Import another file</button>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <ImportWizard
      fields={FIELDS}
      check={check}
      describe={(v: PoolImportRow) => <>{v.registration_id}{v.category ? `, ${v.category}` : ""}{v.base_price !== null ? `, base ${v.base_price}` : ""}</>}
      onImport={async (_file, rows) => {
        const r = await importPool(auctionId, rows);
        if (!r.ok) { toast.error(r.error); return; }
        setResult(r.data!);
        router.refresh();
      }}
    />
  );
}
