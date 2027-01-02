"use client";

import { useRef, useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { getBrowserClient } from "@/lib/supabase/client";
import { publicStorageUrl } from "@/lib/env";
import { shrinkImage } from "@/lib/shrink-image";
import { putToSignedUrl } from "@/lib/upload-client";
import type { MediaFolder } from "@/lib/file-paths";
import { prepareMediaUpload } from "@/app/admin/(console)/upload-actions";

/**
 * Upload public website media: to Cloudflare R2 when it is set up, otherwise
 * to Supabase Storage. The server checks the administrator's permission
 * before it hands out the upload address.
 *
 * Photos are shrunk in the browser first (gallery and news photos, and any
 * JPEG). PNG and WebP logos keep their transparency and are sent as they are.
 */
export async function uploadPublicMedia(folder: MediaFolder, original: File, accept = ["image/jpeg", "image/png", "image/webp"]) {
  if (!accept.includes(original.type)) throw new Error("This file type isn't supported here.");
  const max = original.type === "video/mp4" ? 50 : original.type.startsWith("audio/") ? 15 : 8;
  if (original.size > max * 1024 * 1024) throw new Error(`Choose a file smaller than ${max} MB.`);
  const photo = original.type === "image/jpeg" || folder === "gallery" || folder === "news";
  const file = photo ? await shrinkImage(original, { maxSide: 2000 }) : original;
  const target = await prepareMediaUpload(folder, { mime_type: file.type, size_bytes: file.size });
  if (!target.ok) throw new Error(target.error);
  const t = target.data!;
  if (t.kind === "r2") {
    await putToSignedUrl(t.url, file);
  } else {
    const { error } = await getBrowserClient().storage.from("public-media").upload(t.path, file, { contentType: file.type, cacheControl: "31536000" });
    if (error) throw new Error("Upload failed. Check your permissions and try again.");
  }
  return t.path;
}

export function MediaUpload({
  folder, value, onChange, label = "Upload image", aspect = "square", hint,
}: {
  folder: MediaFolder;
  value: string | null;
  onChange: (path: string | null) => void;
  label?: string;
  aspect?: "square" | "wide";
  hint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadPublicMedia(folder, file));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  const url = publicStorageUrl(value);
  return (
    <div className="flex items-center gap-4">
      <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-night", aspect === "wide" ? "h-20 w-36" : "size-20")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="size-full object-contain p-1" /> : <ImageUp className="size-6 text-steel" aria-hidden />}
      </div>
      <div className="space-y-1.5">
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => input.current?.click()}>{url ? "Replace" : label}</Button>
          {url && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Remove image">
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
        {hint && <p className="text-xs text-steel">{hint}</p>}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
