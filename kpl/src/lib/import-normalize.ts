// Turn free-form spreadsheet values into database values. Used in the browser
// for the preview and again on the server before importing.
const squash = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function normRole(v: unknown) {
  const s = squash(v);
  if (!s) return null;
  if (/^(wk|wicketkeeper|keeper|wicketkeeperbatsman|wkbatsman|wkbat)/.test(s) || s.includes("keeper")) return "wicketkeeper";
  if (s.includes("allround") || s === "ar" || s === "allrounder") return "all_rounder";
  if (s.startsWith("bowl") || s === "bowler") return "bowler";
  if (s.startsWith("bat") || s === "batter" || s === "batsman" || s === "batsmen") return "batsman";
  return null;
}

import { TSHIRT_SIZES as SIZES } from "@/lib/labels";

/** "Large", "l", "2XL", "xxl" and "XXXL" all map to the size list. */
export function normSize(v: unknown) {
  const s = String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!s) return null;
  const words: Record<string, (typeof SIZES)[number]> = {
    EXTRASMALL: "XS", SMALL: "S", MEDIUM: "M", LARGE: "L", EXTRALARGE: "XL", "2XL": "XXL", XXXL: "3XL", "3XLARGE": "3XL", XXXXL: "4XL", "4XLARGE": "4XL", XXXXXL: "5XL", "5XLARGE": "5XL",
  };
  const hit = words[s] ?? s;
  return (SIZES as readonly string[]).includes(hit) ? (hit as (typeof SIZES)[number]) : null;
}

/** Flat numbers are stored uppercase: "b-204", "B 204" stay as typed apart from case and spacing. */
export function normFlat(v: unknown) {
  const s = String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();
  return /^[A-Z0-9][A-Z0-9 /.-]{0,19}$/.test(s) ? s : null;
}

export function normJersey(v: unknown) {
  const s = String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();
  return /^[A-Z0-9][A-Z0-9 .'-]{0,14}$/.test(s) ? s : null;
}

/** UPI references are 12 digits; spreadsheets often add spaces or turn them into numbers. */
export function normUtr(v: unknown) {
  const s = String(v ?? "").replace(/[\s-]/g, "");
  return /^\d{12}$/.test(s) ? s : null;
}

export function normInt(v: unknown) {
  const s = String(v ?? "").replace(/[^\d]/g, "");
  return s ? Number(s) : null;
}

/** Guess which file column feeds each field from its header text. */
export function autoMap(headers: string[], fields: { key: string; synonyms: string[] }[]) {
  const out: Record<string, number> = {};
  const used = new Set<number>();
  for (const f of fields) {
    const idx = headers.findIndex((h, i) => !used.has(i) && f.synonyms.some((syn) => squash(h) === squash(syn)));
    const loose = idx >= 0 ? idx : headers.findIndex((h, i) => !used.has(i) && f.synonyms.some((syn) => squash(h).includes(squash(syn))));
    if (loose >= 0) {
      out[f.key] = loose;
      used.add(loose);
    }
  }
  return out;
}

/** "1 (Captains)" and "Set 2: Star Players" become "Captains" and "Star Players"; spaces are tidied. */
export function normCategory(v: unknown) {
  let s = String(v ?? "").replace(/\s+/g, " ").trim();
  const inBrackets = s.match(/^\d+\s*[([](.+)[)\]]$/);
  if (inBrackets) s = inBrackets[1].trim();
  else s = s.replace(/^(set|category|cat|group)?\s*\d+\s*[:.-]\s*/i, "");
  return s.slice(0, 40) || null;
}

/** Names compared loosely: case and spacing do not matter. */
export function nameKey(v: unknown) {
  return String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}
