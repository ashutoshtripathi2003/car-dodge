"use client";

import { useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getBrowserClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/shrink-image";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Uploads a player photo straight to the private bucket with the
 * administrator's own session; storage policies only allow reviewers.
 */
export function PhotoUploader({ url, onUploaded, label = "Upload photo" }: { url?: string | null; onUploaded: (path: string) => Promise<void> | void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(url ?? null);
  async function pick(original?: File) {
    if (!original) return;
    if (!EXT[original.type]) return toast.error("Choose a JPG, PNG or WebP image.");
    if (original.size > 10 * 1024 * 1024) return toast.error("Choose an image smaller than 10 MB.");
    setBusy(true);
    const file = await shrinkImage(original);
    const path = `admin/${crypto.randomUUID()}.${EXT[file.type]}`;
    const { error } = await getBrowserClient().storage.from("player-photos").upload(path, file, { contentType: file.type });
    if (error) {
      setBusy(false);
      return toast.error("Upload failed. You may not have permission to upload player photos.");
    }
    setPreview(URL.createObjectURL(file));
    await onUploaded(path);
    setBusy(false);
    if (input.current) input.current.value = "";
  }
  return (
    <div className="flex items-center gap-4">
      <div className="grid size-24 place-items-center overflow-hidden rounded-xl border border-line bg-night">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <ImageUp className="size-7 text-steel" aria-hidden />}
      </div>
      <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => input.current?.click()}>{preview ? "Replace photo" : label}</Button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
