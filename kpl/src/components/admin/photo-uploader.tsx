"use client";

import { useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getBrowserClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/shrink-image";
import { putToSignedUrl } from "@/lib/upload-client";
import { preparePlayerPhotoUpload } from "@/app/admin/(console)/upload-actions";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Uploads a player photo to private storage: a signed Cloudflare R2 address
 * when R2 is set up, otherwise Supabase Storage with the administrator's own
 * session. Either way only reviewers may upload.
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
    const target = await preparePlayerPhotoUpload({ mime_type: file.type, size_bytes: file.size });
    if (!target.ok) {
      setBusy(false);
      return toast.error(target.error);
    }
    const t = target.data!;
    const path = t.path;
    try {
      if (t.kind === "r2") await putToSignedUrl(t.url, file);
      else {
        const { error } = await getBrowserClient().storage.from("player-photos").upload(path, file, { contentType: file.type });
        if (error) throw new Error("Upload failed. You may not have permission to upload player photos.");
      }
    } catch (e) {
      setBusy(false);
      return toast.error((e as Error).message);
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
