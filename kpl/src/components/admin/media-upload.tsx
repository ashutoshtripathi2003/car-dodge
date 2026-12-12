"use client";

import { useRef, useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { getBrowserClient } from "@/lib/supabase/client";
import { publicStorageUrl } from "@/lib/env";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/svg+xml": "svg", "video/mp4": "mp4" };

/** Upload to the public website media bucket (storage policies limit this to staff). */
export async function uploadPublicMedia(folder: string, file: File, accept = ["image/jpeg", "image/png", "image/webp"]) {
  if (!accept.includes(file.type)) throw new Error("This file type isn't supported here.");
  const max = file.type === "video/mp4" ? 50 : 8;
  if (file.size > max * 1024 * 1024) throw new Error(`Choose a file smaller than ${max} MB.`);
  const path = `${folder}/${crypto.randomUUID()}.${EXT[file.type]}`;
  const { error } = await getBrowserClient().storage.from("public-media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) throw new Error("Upload failed. Check your permissions and try again.");
  return path;
}

export function MediaUpload({
  folder, value, onChange, label = "Upload image", aspect = "square", hint,
}: {
  folder: string;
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
