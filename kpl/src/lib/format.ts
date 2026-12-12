const IST = "Asia/Kolkata";

export function formatMoney(amount: number | string | null | undefined, symbol = "₹") {
  if (amount === null || amount === undefined || amount === "") return "—";
  return `${symbol}${Number(amount).toLocaleString("en-IN")}`;
}

/** Compact amounts for the big screen: ₹1.25L, ₹2.5Cr. */
export function formatMoneyShort(amount: number | null | undefined, symbol = "₹") {
  if (amount === null || amount === undefined) return "—";
  const n = Number(amount);
  if (n >= 1_00_00_000) return `${symbol}${trim(n / 1_00_00_000)}Cr`;
  if (n >= 1_00_000) return `${symbol}${trim(n / 1_00_000)}L`;
  if (n >= 1_000) return `${symbol}${trim(n / 1_000)}K`;
  return `${symbol}${n}`;
}
const trim = (n: number) => (Math.round(n * 100) / 100).toString();

export function formatDate(value: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = {}) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short", year: "numeric", ...opts }).format(
    new Date(value),
  );
}

export function formatDateTime(value: string | Date | null | undefined) {
  return formatDate(value, { hour: "numeric", minute: "2-digit", hour12: true });
}

export function formatTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(value));
}

/** Date-only values (YYYY-MM-DD) without timezone shifts. */
export function formatDob(value: string | null | undefined) {
  if (!value) return "—";
  const [y, m, d] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function ageFromDob(dob: string | null | undefined, at = new Date()) {
  if (!dob) return null;
  const [y, m, d] = dob.split("-").map(Number);
  let age = at.getFullYear() - y;
  if (at.getMonth() + 1 < m || (at.getMonth() + 1 === m && at.getDate() < d)) age -= 1;
  return age;
}

/** Convert a datetime-local input (interpreted as IST) to ISO. */
export function istLocalToIso(local: string) {
  if (!local) return null;
  return new Date(`${local}:00+05:30`).toISOString();
}

/** ISO → value for <input type="datetime-local"> in IST. */
export function isoToIstLocal(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
