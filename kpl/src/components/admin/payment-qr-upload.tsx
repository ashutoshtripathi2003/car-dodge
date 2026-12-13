"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { publicStorageUrl } from "@/lib/env";
import { parseUpiQr, readQrImage, readUpiQrFromUrl, type UpiQr } from "@/lib/upi-qr";
import { uploadPublicMedia } from "./media-upload";

export type QrDetails = Pick<UpiQr, "upiId" | "payee">;

type Reading = { url: string; qr: UpiQr | null };

export function PaymentQrUpload({ value, onChange }: { value: string | null; onChange: (path: string | null, found?: QrDetails) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = publicStorageUrl(value);
  // What the saved or newly uploaded QR says, read the same way the
  // registration page reads it, so the status here matches what players get.
  const [reading, setReading] = useState<Reading | null>(null);
  useEffect(() => {
    if (!url || reading?.url === url) return;
    let live = true;
    readUpiQrFromUrl(url).then((qr) => {
      if (live) setReading({ url, qr });
    });
    return () => {
      live = false;
    };
  }, [url, reading?.url]);
  const current = url && reading?.url === url ? reading : null;

  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      let text: string | null = null;
      try {
        text = await readQrImage(file);
      } catch {
        text = null;
      }
      const found = text ? parseUpiQr(text) : null;
      if (text && !found) {
        toast.error("This QR code is not a UPI payment code. Use the QR from your bank or UPI app's \"receive money\" screen.");
        return;
      }
      const path = await uploadPublicMedia("site", file);
      const newUrl = publicStorageUrl(path);
      if (newUrl) setReading({ url: newUrl, qr: found });
      onChange(path, found ? { upiId: found.upiId, payee: found.payee } : undefined);
      if (!found) toast.warning("QR code added, but it could not be read here. Check that it scans in a UPI app, and type the UPI ID below. Save the rules to publish it.");
      else if (found.business) toast.success(`Business QR added. It pays ${found.upiId}, and phones get a "Pay with a UPI app" button. Save the rules to publish it.`);
      else toast.success(`QR code added. It pays ${found.upiId}. Save the rules to publish it.`);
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
        {url && <QrStatus reading={current} />}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

function QrStatus({ reading }: { reading: Reading | null }) {
  if (!reading) return <p className="text-xs text-steel">Reading the QR code…</p>;
  if (!reading.qr)
    return <p className="text-xs text-ember">This QR code could not be read. Upload a clearer screenshot, or players can only scan it.</p>;
  if (reading.qr.business)
    return (
      <p className="text-xs text-success">
        Business UPI QR. Players on phones get a &ldquo;Pay with a UPI app&rdquo; button with the fee filled in.
      </p>
    );
  return (
    <p className="max-w-md text-xs text-steel">
      No merchant code in this QR. Players scan it or pay to the UPI ID, which works. UPI apps decline the &ldquo;Pay with a UPI app&rdquo; button
      for personal and small-merchant UPI IDs, so the button appears only for a QR with a merchant code (MCC), such as a bank&apos;s merchant QR.
    </p>
  );
}
