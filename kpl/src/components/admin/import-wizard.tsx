"use client";

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { cn } from "@/components/ui/cn";
import { autoMap } from "@/lib/import-normalize";

export interface ImportField {
  key: string;
  label: string;
  required?: boolean;
  synonyms: string[];
}

export interface RowCheck<T> {
  value?: T;
  errors: string[];
}

const NO_FILL: string[] = [];

interface Parsed {
  fileName: string;
  headers: string[];
  rows: string[][];
}

/**
 * Upload a spreadsheet, map its columns to fields, preview every row with its
 * validation result, then import only the valid rows.
 */
export function ImportWizard<T>({
  fields, check, onImport, options, describe, fillDown = NO_FILL,
}: {
  fields: ImportField[];
  /** Fields whose empty cells take the value above, as merged cells leave them. */
  fillDown?: string[];
  check: (raw: Record<string, string>) => RowCheck<T>;
  onImport: (fileName: string, rows: T[]) => Promise<void>;
  options?: React.ReactNode;
  describe: (v: T) => React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    const res = await fetch("/api/admin/import/parse", { method: "POST", body: fd });
    const json = await res.json().catch(() => ({ error: "The file could not be read." }));
    setBusy(false);
    if (input.current) input.current.value = "";
    if (!res.ok) return toast.error(json.error);
    setParsed(json);
    setMap(autoMap(json.headers, fields));
  }

  const checked = useMemo(() => {
    if (!parsed) return [];
    const above: Record<string, string> = {};
    return parsed.rows.map((r) => {
      const raw: Record<string, string> = {};
      for (const f of fields) {
        raw[f.key] = map[f.key] !== undefined ? String(r[map[f.key]] ?? "") : "";
        if (fillDown.includes(f.key)) {
          if (raw[f.key].trim()) above[f.key] = raw[f.key];
          else raw[f.key] = above[f.key] ?? "";
        }
      }
      return check(raw);
    });
  }, [parsed, map, fields, check, fillDown]);
  const valid = checked.filter((c) => !c.errors.length && c.value) as { value: T; errors: string[] }[];
  const missing = fields.filter((f) => f.required && map[f.key] === undefined);

  async function run() {
    if (!parsed) return;
    setBusy(true);
    await onImport(parsed.fileName, valid.map((v) => v.value));
    setBusy(false);
  }

  if (!parsed) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-line bg-night/40 px-6 py-14 text-center">
        <FileSpreadsheet className="size-10 text-gold" aria-hidden />
        <div>
          <p className="font-semibold">Upload an Excel (.xlsx) or CSV file</p>
          <p className="mt-1 text-sm text-steel">The first row must contain column headings. Up to 2,000 rows and 4 MB.</p>
        </div>
        <Button loading={busy} onClick={() => input.current?.click()}>Choose file</Button>
        <input ref={input} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" tabIndex={-1} onChange={(e) => upload(e.target.files?.[0])} />
      </div>
    );
  }

  const shown = checked.map((c, i) => ({ c, i })).filter(({ c }) => !onlyErrors || c.errors.length).slice(0, 300);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <span className="font-semibold">{parsed.fileName}</span> <span className="text-steel">has {parsed.rows.length} rows</span>
        </p>
        <Button variant="ghost" size="sm" onClick={() => setParsed(null)}>Choose a different file</Button>
      </div>

      <section>
        <h2 className="text-sm font-semibold">Match columns</h2>
        <p className="mt-1 text-sm text-steel">We matched what we could from the headings. Check each field before importing.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fields.map((f) => (
            <div key={f.key}>
              <label htmlFor={`map-${f.key}`} className="mb-1 block text-xs text-mist">
                {f.label}{f.required && <span className="text-gold"> *</span>}
              </label>
              <Select id={`map-${f.key}`} value={map[f.key] ?? ""} className="h-9 text-sm"
                onChange={(e) => setMap((m) => { const n = { ...m }; if (e.target.value === "") delete n[f.key]; else n[f.key] = Number(e.target.value); return n; })}>
                <option value="">Not in file</option>
                {parsed.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
              </Select>
            </div>
          ))}
        </div>
      </section>

      {options}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">Preview</h2>
          <div className="flex items-center gap-4 text-sm">
            <span className="flex items-center gap-1.5 text-success"><CheckCircle2 className="size-4" aria-hidden /> {valid.length} ready</span>
            <span className="flex items-center gap-1.5 text-danger"><TriangleAlert className="size-4" aria-hidden /> {checked.length - valid.length} with problems</span>
            <label className="flex items-center gap-2 text-steel">
              <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} className="accent-[var(--color-gold)]" /> Show problems only
            </label>
          </div>
        </div>
        <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-night-2 text-left text-xs text-steel">
              <tr><th className="px-3 py-2 font-medium">Row</th><th className="px-3 py-2 font-medium">Player</th><th className="px-3 py-2 font-medium">Result</th></tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {shown.map(({ c, i }) => (
                <tr key={i} className={cn(c.errors.length && "bg-danger/5")}>
                  <td className="px-3 py-2 text-steel tabular">{i + 2}</td>
                  <td className="px-3 py-2">{c.value ? describe(c.value) : parsed.rows[i].slice(0, 3).join(", ")}</td>
                  <td className="px-3 py-2">{c.errors.length ? <span className="text-danger">{c.errors.join("; ")}</span> : <span className="text-success">Ready</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {checked.length > 300 && <p className="mt-2 text-xs text-steel">Showing the first 300 rows.</p>}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
        {missing.length > 0 && <p className="text-sm text-danger">Match a column for: {missing.map((m) => m.label).join(", ")}</p>}
        <Button size="lg" loading={busy} disabled={!valid.length || missing.length > 0} onClick={run}>
          Import {valid.length} row{valid.length === 1 ? "" : "s"}
        </Button>
      </div>
    </div>
  );
}
