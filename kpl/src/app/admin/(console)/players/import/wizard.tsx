"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImportWizard, type ImportField, type RowCheck } from "@/components/admin/import-wizard";
import { Checkbox, Field, Select } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { normBatting, normBowling, normDate, normInt, normMobile, normRole, normSkill } from "@/lib/import-normalize";
import { label, REGISTRATION_STATUSES } from "@/lib/labels";
import { importPlayers, type ImportResult, type ImportRow } from "./actions";

const FIELDS: ImportField[] = [
  { key: "registration_id", label: "Registration ID", synonyms: ["registration id", "reg id", "player id", "registration no", "reg no", "id"] },
  { key: "full_name", label: "Full name", required: true, synonyms: ["full name", "player name", "name"] },
  { key: "date_of_birth", label: "Date of birth", required: true, synonyms: ["date of birth", "dob", "birth date", "birthdate"] },
  { key: "mobile", label: "Mobile", required: true, synonyms: ["mobile", "mobile number", "phone", "contact", "mobile no"] },
  { key: "whatsapp", label: "WhatsApp", synonyms: ["whatsapp", "whatsapp number"] },
  { key: "email", label: "Email", synonyms: ["email", "email address", "e-mail"] },
  { key: "city", label: "City", synonyms: ["city", "village", "town", "location"] },
  { key: "playing_role", label: "Playing role", required: true, synonyms: ["role", "playing role", "player role", "speciality", "type"] },
  { key: "batting_style", label: "Batting style", synonyms: ["batting style", "batting", "bat"] },
  { key: "bowling_style", label: "Bowling style", synonyms: ["bowling style", "bowling", "bowl"] },
  { key: "skill_level", label: "Skill level", synonyms: ["skill level", "skill", "level"] },
  { key: "experience_years", label: "Experience (years)", synonyms: ["experience", "years of experience", "experience years"] },
  { key: "experience_summary", label: "Notes", synonyms: ["notes", "remarks", "about", "summary"] },
];

function check(raw: Record<string, string>): RowCheck<ImportRow> {
  const errors: string[] = [];
  const name = raw.full_name.replace(/\s+/g, " ").trim();
  const dob = normDate(raw.date_of_birth);
  const mobile = normMobile(raw.mobile);
  const role = normRole(raw.playing_role);
  const reg = raw.registration_id.trim().toUpperCase() || null;
  const email = raw.email.trim().toLowerCase() || null;
  if (name.length < 2) errors.push("Name missing");
  if (!dob) errors.push(raw.date_of_birth ? `Date "${raw.date_of_birth}" not recognised (use DD/MM/YYYY)` : "Date of birth missing");
  if (!mobile) errors.push(raw.mobile ? `Mobile "${raw.mobile}" is not a valid 10-digit number` : "Mobile missing");
  if (!role) errors.push(raw.playing_role ? `Role "${raw.playing_role}" not recognised` : "Role missing");
  if (reg && !/^[A-Z0-9]{2,10}-\d{3,6}$/.test(reg)) errors.push(`Registration ID "${reg}" has the wrong format`);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push("Email not valid");
  const batting = normBatting(raw.batting_style);
  if (raw.batting_style && !batting) errors.push(`Batting "${raw.batting_style}" not recognised`);
  const bowling = normBowling(raw.bowling_style);
  if (raw.bowling_style && !bowling) errors.push(`Bowling "${raw.bowling_style}" not recognised`);
  const exp = normInt(raw.experience_years);
  if (errors.length) return { errors };
  return {
    errors: [],
    value: {
      registration_id: reg, full_name: name, date_of_birth: dob!, mobile: mobile!, whatsapp: normMobile(raw.whatsapp), email,
      city: raw.city.trim() || null, playing_role: role as ImportRow["playing_role"], batting_style: batting as ImportRow["batting_style"],
      bowling_style: bowling as ImportRow["bowling_style"], skill_level: normSkill(raw.skill_level) as ImportRow["skill_level"],
      experience_years: exp !== null && exp <= 60 ? exp : null, experience_summary: raw.experience_summary.trim().slice(0, 2000) || null,
    },
  };
}

export function PlayerImport() {
  const router = useRouter();
  const [status, setStatus] = useState("approved");
  const [eligible, setEligible] = useState(false);
  const [update, setUpdate] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const checkRow = useCallback(check, []);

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
      check={checkRow}
      describe={(v) => <><span className="font-medium">{v.full_name}</span> <span className="text-steel">{label(v.playing_role)}, {v.mobile}</span></>}
      options={
        <section className="flex flex-wrap items-end gap-6 rounded-xl border border-line bg-night/40 p-4">
          <Field label="Status for new players" htmlFor="imp-status" className="w-52">
            <Select id="imp-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {REGISTRATION_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </Select>
          </Field>
          <Checkbox id="imp-eligible" checked={eligible && status === "approved"} disabled={status !== "approved"} onChange={(e) => setEligible(e.target.checked)} label="Mark imported players auction-eligible" />
          <Checkbox id="imp-update" checked={update} onChange={(e) => setUpdate(e.target.checked)} label="Update players who are already registered" description="Otherwise matches are skipped" />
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
