/**
 * Reading UPI QR codes in the browser, and building the "Pay with a UPI app"
 * link from a business (merchant) QR.
 *
 * UPI apps decline payments to personal UPI IDs that a website opens with the
 * amount filled in, so the link is only offered for a business QR: one that
 * carries a merchant category code (`mc`) other than 0000, or a Paytm for
 * Business QR. A personal QR has no `mc`, or `mc=0000`.
 */

export interface UpiQr {
  upiId: string;
  payee: string | null;
  /** True for a business (merchant) QR, which UPI apps accept from a website link. */
  business: boolean;
  params: URLSearchParams;
}

const UPI_ID = /^[A-Za-z0-9._-]{2,200}@[A-Za-z][A-Za-z0-9.-]{1,63}$/;

/**
 * Paytm for Business QR codes carry no merchant code: the business shows in
 * the UPI ID itself ("paytm.s1ab2cd@pty", or "paytmqr…@paytm" on older ones).
 * Paytm's personal UPI IDs use other handles (@ptyes, @ptaxis, @pthdfc, @ptsbi).
 */
const PAYTM_BUSINESS = [/^paytm\.[a-z0-9]+@pty$/i, /^paytmqr[a-z0-9]+@paytm$/i];

/** "upi://pay?pa=name@bank&pn=Payee&mc=5411" -> details. Anything else -> null. */
export function parseUpiQr(text: string): UpiQr | null {
  const t = text.trim();
  if (!/^upi:\/\/pay\?/i.test(t)) return null;
  const params = new URLSearchParams(t.replace(/^upi:\/\/pay\?/i, ""));
  const upiId = params.get("pa")?.trim();
  if (!upiId || !UPI_ID.test(upiId)) return null;
  const payee = params.get("pn")?.trim().slice(0, 60) || null;
  const mc = params.get("mc")?.trim() ?? "";
  const merchantCode = /^\d{4}$/.test(mc) && mc !== "0000";
  return { upiId, payee, business: merchantCode || PAYTM_BUSINESS.some((r) => r.test(upiId)), params };
}

/**
 * The link behind "Pay with a UPI app": the business QR's own details with the
 * fee filled in. Null for a personal QR. The signature and secure-QR mode are
 * dropped because they cover the QR as printed, without an amount.
 */
export function upiPayLink(qr: UpiQr | null, amount: number): string | null {
  if (!qr?.business) return null;
  const out = new URLSearchParams();
  for (const [k, v] of qr.params) {
    if (!["am", "mam", "cu", "sign", "mode"].includes(k.toLowerCase())) out.set(k, v);
  }
  out.set("am", amount.toFixed(2));
  out.set("cu", "INR");
  // Spaces as %20 and a plain "@" in the UPI ID: some UPI apps read "+" and "%40" literally.
  return `upi://pay?${out.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`;
}

/** Read the QR code in an image. Large photos are scaled down first. Null if none is found. */
export async function readQrImage(image: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(image);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  // A white background, so QR codes saved with transparency still read.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const { default: jsQR } = await import("jsqr");
  return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

/** Fetch an image and read its UPI QR code. Null if it cannot be fetched or read. */
export async function readUpiQrFromUrl(url: string): Promise<UpiQr | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await readQrImage(await res.blob());
    return text ? parseUpiQr(text) : null;
  } catch {
    return null;
  }
}
