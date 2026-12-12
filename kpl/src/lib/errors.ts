// Turn database / API errors into messages an administrator or player can act on.
const CODES: Record<string, string> = {
  KPL_DUPLICATE_MOBILE: "This mobile number is already registered. Use Registration Status to check your application.",
  KPL_DUPLICATE_EMAIL: "This email address is already registered. Use Registration Status to check your application.",
  KPL_DUPLICATE_PLAYER: "A player with this name and flat number is already registered. Use Registration Status to check it.",
  KPL_DUPLICATE_UTR: "This UPI reference number has already been used for another registration. Check the number in your payment app.",
  KPL_PAYMENTS_NOT_SET_UP: "Online payment is not set up yet, so registrations cannot be accepted. Contact the organising committee.",
  KPL_DUPLICATE_SUBMISSION: "This registration was already submitted.",
  KPL_REGISTRATION_CLOSED: "Registrations are closed.",
  KPL_AGE_OUT_OF_RANGE: "Your age is outside the eligibility range for KPL 2027.",
  KPL_AUCTION_NOT_LIVE: "The auction is not live. Start or resume it first.",
  KPL_AUCTION_PAUSED: "The auction is paused. Resume it to continue bidding.",
  KPL_LOT_NOT_LIVE: "This player is no longer on the block.",
  KPL_TIMER_EXPIRED: "Bidding time is up. Restart the clock to accept more bids.",
  KPL_FORBIDDEN: "You do not have permission to do that.",
};

export function friendlyError(error: unknown): string {
  if (!error) return "Something went wrong. Try again.";
  const e = error as { message?: string; code?: string };
  const msg = e.message ?? String(error);
  const m = msg.match(/(KPL_[A-Z_]+)(?::\s*(.*))?/);
  if (m) {
    const [, code, detail] = m;
    if (detail && !["KPL_FORBIDDEN"].includes(code)) return capitalise(detail.replace(/^missing permission \w+$/, CODES.KPL_FORBIDDEN));
    return CODES[code] ?? capitalise(detail ?? code.replace(/^KPL_/, "").toLowerCase().replace(/_/g, " "));
  }
  if (e.code === "42501" || /permission denied|row-level security/i.test(msg)) return CODES.KPL_FORBIDDEN;
  if (e.code === "23505") return "That already exists. Use a different value.";
  if (e.code === "23514" || /check constraint/i.test(msg)) return "One of the values is not allowed. Check the form and try again.";
  if (e.code === "23503") return "This record is still in use elsewhere and cannot be removed.";
  if (/fetch failed|network/i.test(msg)) return "Could not reach the server. Check your connection and try again.";
  return msg.length < 200 ? msg : "Something went wrong. Try again.";
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };
