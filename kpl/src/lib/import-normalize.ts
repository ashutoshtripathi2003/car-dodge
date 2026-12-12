// Turn free-form spreadsheet values into database values. Used in the browser
// for the preview and again on the server before importing.
import { normalizeMobile } from "./validation";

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

export function normBatting(v: unknown) {
  const s = squash(v);
  if (!s) return null;
  if (s.startsWith("l")) return "left_handed";
  if (s.startsWith("r")) return "right_handed";
  return null;
}

export function normBowling(v: unknown) {
  const s = squash(v);
  if (!s) return null;
  if (/^(none|no|na|doesnotbowl|nobowling|dnb|nil)$/.test(s)) return "does_not_bowl";
  const left = s.includes("left") || s.startsWith("la") || s.startsWith("sla");
  const kind = s.includes("spin") || s.includes("offbreak") || s.includes("legbreak") || s.includes("orthodox") || s.includes("chinaman") ? "spin"
    : s.includes("medium") || s.includes("med") ? "medium"
    : s.includes("fast") || s.includes("pace") || s.includes("quick") ? "fast"
    : null;
  if (!kind) return null;
  return `${left ? "left" : "right"}_arm_${kind}`;
}

export function normSkill(v: unknown) {
  const s = squash(v);
  if (!s) return null;
  return (["beginner", "intermediate", "advanced", "professional"] as const).find((k) => s.startsWith(k.slice(0, 4))) ?? null;
}

/** Accepts ISO dates, dd/mm/yyyy, dd-mm-yyyy and dd.mm.yyyy (Indian day-first order). */
export function normDate(v: unknown) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += y > 30 ? 1900 : 2000;
  } else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 1931 || dt > new Date()) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function normMobile(v: unknown) {
  const m = normalizeMobile(String(v ?? ""));
  return /^[6-9]\d{9}$/.test(m) ? m : null;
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
