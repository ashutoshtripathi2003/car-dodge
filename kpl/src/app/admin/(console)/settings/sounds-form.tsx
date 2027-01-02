"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Music, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadPublicMedia } from "@/components/admin/media-upload";
import { publicStorageUrl } from "@/lib/env";
import { AUDIO_MAX_MB, AUDIO_TYPES, SOUND_SLOTS, audioType, type DisplaySounds, type SoundSlot } from "@/lib/display-sounds";
import { saveDisplaySounds } from "./actions";

/**
 * Upload real sound recordings for the big screen. Each change is saved at
 * once. A slot left empty uses the built-in sound.
 */
export function SoundsForm({ initial }: { initial: DisplaySounds }) {
  const [sounds, setSounds] = useState<DisplaySounds>(initial);
  const [busySlot, setBusySlot] = useState<SoundSlot | null>(null);
  const [, start] = useTransition();
  const router = useRouter();

  function save(next: DisplaySounds, slot: SoundSlot) {
    setBusySlot(slot);
    start(async () => {
      const r = await saveDisplaySounds(next);
      setBusySlot(null);
      if (r.ok) { setSounds(next); toast.success(r.message); router.refresh(); } else toast.error(r.error);
    });
  }

  async function upload(slot: SoundSlot, original: File) {
    const type = audioType(original);
    if (!type) return toast.error("Choose an MP3, M4A, AAC, OGG, WAV or WebM sound file.");
    if (original.size > AUDIO_MAX_MB * 1024 * 1024) return toast.error(`Choose a sound file smaller than ${AUDIO_MAX_MB} MB.`);
    setBusySlot(slot);
    try {
      const file = new File([original], original.name, { type });
      const path = await uploadPublicMedia("sounds", file, Object.keys(AUDIO_TYPES));
      save({ ...sounds, [slot]: path }, slot);
    } catch (e) {
      setBusySlot(null);
      toast.error((e as Error).message);
    }
  }

  function remove(slot: SoundSlot) {
    const next = { ...sounds };
    delete next[slot];
    save(next, slot);
  }

  return (
    <div className="divide-y divide-line">
      {SOUND_SLOTS.map((s) => (
        <SoundRow key={s.key} label={s.label} hint={s.hint} path={sounds[s.key] ?? null} busy={busySlot === s.key}
          disabled={busySlot !== null && busySlot !== s.key} builtIn={s.key !== "music"}
          onPick={(f) => upload(s.key, f)} onRemove={() => remove(s.key)} />
      ))}
    </div>
  );
}

function SoundRow({ label, hint, path, busy, disabled, builtIn, onPick, onRemove }: {
  label: string; hint: string; path: string | null; busy: boolean; disabled: boolean; builtIn: boolean;
  onPick: (f: File) => void; onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const url = publicStorageUrl(path);
  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium text-paper"><Music className="size-4 text-steel" aria-hidden />{label}</p>
        <p className="mt-0.5 text-xs text-steel">{hint}</p>
        <p className="mt-1 text-xs text-mist">{url ? "Your recording is used." : builtIn ? "Empty: the built-in sound plays." : "Empty: no music plays."}</p>
        {/* Preview of the uploaded file. */}
        {url && <audio controls preload="none" src={url} className="mt-2 h-9 w-full max-w-sm" aria-label={`Play ${label}`} />}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button type="button" variant="outline" size="sm" loading={busy} disabled={disabled} onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden />{url ? "Replace" : "Upload"}
        </Button>
        {url && (
          <Button type="button" variant="ghost" size="sm" disabled={busy || disabled} onClick={onRemove} aria-label={`Remove ${label}`}>
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
      <input ref={input} type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav,.webm" className="hidden" tabIndex={-1}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
    </div>
  );
}
