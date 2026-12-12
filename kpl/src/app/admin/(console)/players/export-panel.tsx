"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { Field, Select, Checkbox } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { label, PLAYING_ROLES, REGISTRATION_STATUSES } from "@/lib/labels";

export function ExportPanel({ search, matching }: { search: string; matching: number }) {
  const [preset, setPreset] = useState("filtered");
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const [format, setFormat] = useState("xlsx");
  const [full, setFull] = useState(false);
  const [split, setSplit] = useState(false);

  const sp = new URLSearchParams(preset === "filtered" ? search.replace(/^\?/, "") : "");
  sp.set("format", format);
  if (preset === "status") {
    sp.set("preset", "filtered");
    if (status) sp.set("status", status);
  } else sp.set("preset", preset);
  const jersey = preset === "jersey";
  if (role && preset !== "filtered" && !jersey) sp.set("role", role);
  if (full && !jersey) sp.set("detail", "full");
  if (split && format === "xlsx" && !jersey) sp.set("split", "role");
  const href = `/api/admin/players/export?${sp}`;

  return (
    <Panel className="mt-6" as="section">
      <div id="export" className="scroll-mt-20" />
      <PanelHeader title="Export players" description="Exports contain private player details and payment references. Each export is recorded in the audit log." />
      <div className="flex flex-wrap items-end gap-4 p-5">
        <Field label="Which players" htmlFor="ex-preset" className="w-56">
          <Select id="ex-preset" value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="filtered">Current filters ({matching})</option>
            <option value="all">All active players</option>
            <option value="approved">Approved players</option>
            <option value="eligible">Auction-eligible players</option>
            <option value="jersey">Jersey order (approved, with size totals)</option>
            <option value="status">By registration status</option>
          </Select>
        </Field>
        {preset === "status" && (
          <Field label="Status" htmlFor="ex-status" className="w-44">
            <Select id="ex-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any status</option>
              {REGISTRATION_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </Select>
          </Field>
        )}
        {preset !== "filtered" && preset !== "jersey" && (
          <Field label="Role" htmlFor="ex-role" className="w-40">
            <Select id="ex-role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All roles</option>
              {PLAYING_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Format" htmlFor="ex-format" className="w-40">
          <Select id="ex-format" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV</option>
            <option value="pdf">PDF</option>
          </Select>
        </Field>
        {preset !== "jersey" && <div className="flex flex-col gap-2 pb-1">
          <Checkbox id="ex-full" checked={full} onChange={(e) => setFull(e.target.checked)} label="Complete details" />
          {format === "xlsx" && <Checkbox id="ex-split" checked={split} onChange={(e) => setSplit(e.target.checked)} label="Add a sheet per role" />}
        </div>}
        <a href={href} className={buttonClass("gold", "lg", "ml-auto")} download>
          <Download className="size-4" aria-hidden /> Download
        </a>
      </div>
    </Panel>
  );
}
