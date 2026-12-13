"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImportWizard, type ImportField, type RowCheck } from "@/components/admin/import-wizard";
import { buttonClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { nameKey, normCategory, normInt, normRole } from "@/lib/import-normalize";
import { label } from "@/lib/labels";
import { importPool, type PoolImportRow } from "../../actions";

const FIELDS: ImportField[] = [
  { key: "registration_id", label: "Registration ID", synonyms: ["registration id", "reg id", "player id", "registration no", "reg no"] },
  { key: "full_name", label: "Player name", synonyms: ["player name", "full name", "name"] },
  { key: "playing_role", label: "Playing role", synonyms: ["playing role", "role", "type", "player type", "speciality"] },
  { key: "category", label: "Category", synonyms: ["category", "set", "group", "pool", "grade", "slide number", "slide"] },
  { key: "base_price", label: "Base price", synonyms: ["base price", "base", "starting price", "reserve"] },
];
// Merged cells (one category and price for a block of players) come through
// blank below their first row.
const FILL_DOWN = ["category", "base_price"];

interface Result { added: number; registered: number; categoriesCreated: string[]; problems: string[] }

export function PoolImport({ auctionId, categories, canRegister }: { auctionId: string; categories: string[]; canRegister: boolean }) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [createCategories, setCreateCategories] = useState(true);
  const [registerMissing, setRegisterMissing] = useState(canRegister);

  const check = useCallback((raw: Record<string, string>): RowCheck<PoolImportRow> => {
    const known = new Set(categories.map(nameKey));
    const errors: string[] = [];
    const reg = raw.registration_id.trim().toUpperCase() || null;
    const name = raw.full_name.replace(/\s+/g, " ").trim() || null;
    const role = normRole(raw.playing_role);
    const category = normCategory(raw.category);
    const price = raw.base_price.replace(/[₹,\s]/g, "");
    const base = price ? normInt(price) : null;
    if (!reg && !name) errors.push("Registration ID or name missing");
    if (reg && !/^[A-Z0-9]{2,10}-\d{3,6}$/.test(reg)) errors.push(`Registration ID "${reg}" has the wrong format`);
    if (name && name.length < 2) errors.push(`Name "${name}" is too short`);
    if (category && !createCategories && !known.has(nameKey(category))) errors.push(`Category "${category}" does not exist. Add it on the Auctions page, or tick "Create categories".`);
    if (price && (base === null || base < 0)) errors.push(`Base price "${raw.base_price}" is not a number`);
    if (errors.length) return { errors };
    return { errors: [], value: { registration_id: reg, full_name: name, playing_role: role as PoolImportRow["playing_role"], category, base_price: base } };
  }, [categories, createCategories]);

  if (result) {
    return (
      <Panel className="p-6">
        <div role="status">
          <h2 className="font-display text-2xl">Import finished</h2>
          <ul className="mt-2 space-y-1 text-mist">
            <li>{result.added} player{result.added === 1 ? "" : "s"} added to the pool.</li>
            {result.registered > 0 && <li>{result.registered} new player{result.registered === 1 ? "" : "s"} registered as approved and auction-eligible.</li>}
            {result.categoriesCreated.length > 0 && <li>Categories created: {result.categoriesCreated.join(", ")}. Check their base prices on the Auctions page.</li>}
          </ul>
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
      fillDown={FILL_DOWN}
      check={check}
      describe={(v: PoolImportRow) => (
        <>
          <span className="font-medium">{v.full_name ?? v.registration_id}</span>{" "}
          <span className="text-steel">
            {[v.full_name && v.registration_id, v.playing_role && label(v.playing_role), v.category, v.base_price !== null && `base ${v.base_price}`].filter(Boolean).join(", ")}
          </span>
        </>
      )}
      options={
        <section className="flex flex-wrap items-start gap-6 rounded-xl border border-line bg-night/40 p-4">
          <Checkbox id="pool-create-cats" checked={createCategories} onChange={(e) => setCreateCategories(e.target.checked)}
            label="Create categories that do not exist yet" description="Uses the base price in the file, one player per team in a draw" />
          <Checkbox id="pool-register" checked={registerMissing && canRegister} disabled={!canRegister} onChange={(e) => setRegisterMissing(e.target.checked)}
            label="Register players who are not found by name"
            description={canRegister ? "They are added as approved and auction-eligible, paid offline" : "Needs the player review permission"} />
          <p className="basis-full text-xs text-steel">Players are found by registration ID, or else by name. A blank category or base price takes the value from the row above, as merged cells do.</p>
        </section>
      }
      onImport={async (_file, rows) => {
        const r = await importPool(auctionId, rows, { createCategories, registerMissing: registerMissing && canRegister });
        if (!r.ok) { toast.error(r.error); return; }
        setResult(r.data!);
        router.refresh();
      }}
    />
  );
}
