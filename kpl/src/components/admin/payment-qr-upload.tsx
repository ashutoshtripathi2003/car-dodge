"use client";

import { useRef, useState } from "react";
import { QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { publicStorageUrl } from "@/lib/env";
import { uploadPublicMedia } from "./media-upload";

export interface QrDetails {
  upiId: string;
  payee: string | null;
}

/** Read a QR code from an image in the browser. Large photos are scaled down first. */
async function readQr(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  const { default: jsQR } = await import("jsqr");
  const result = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" });
  return result?.data ?? null;
}

/** "upi://pay?pa=name@bank&pn=Payee" -> { upiId, payee }. Anything else -> null. */
export function parseUpi(text: string): QrDetails | null {
  if (!/^upi:\/\/pay\?/i.test(text.trim())) return null;
  const params = new URLSearchParams(text.trim().replace(/^upi:\/\/pay\?/i, ""));
  const upiId = params.get("pa")?.trim();
  if (!upiId || !/^[A-Za-z0-9._-]{2,200}@[A-Za-z][A-Za-z0-9.-]{1,63}$/.test(upiId)) return null;
  const payee = params.get("pn")?.trim().slice(0, 60) || null;
  return { upiId, payee };
}

export function PaymentQrUpload({ value, onChange }: { value: string | null; onChange: (path: string | null, found?: QrDetails) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = publicStorageUrl(value);

  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      let text: string | null = null;
      try {
        text = await readQr(file);
      } catch {
        text = null;
      }
      const found = text ? parseUpi(text) : null;
      if (text && !found) {
        toast.error("This QR code is not a UPI payment code. Use the QR from your bank or UPI app's \"receive money\" screen.");
        return;
      }
      const path = await uploadPublicMedia("site", file);
      onChange(path, found ?? undefined);
      if (found) toast.success(`QR code added. It pays ${found.upiId}. Save the rules to publish it.`);
      else toast.warning("QR code added, but it could not be read here. Check that it scans in a UPI app, and type the UPI ID below. Save the rules to publish it.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="Payment QR code" className="size-full object-contain p-1" /> : <QrCode className="size-8 text-steel" aria-hidden />}
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-mist">Payment QR code</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => input.current?.click()}>
            {url ? "Replace QR code" : "Upload QR code"}
          </Button>
          {url && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Remove QR code">
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
        <p className="text-xs text-steel">A screenshot or photo of the QR, JPG, PNG or WebP up to 8 MB</p>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
