"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/components/ui/cn";

const KEY = "kpl-display-sound";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
/** Sound is wanted unless it was turned off on this computer. */
const readWanted = () => localStorage.getItem(KEY) !== "off";
function writeWanted(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
  listeners.forEach((fn) => fn());
}

/**
 * Sound on the big screen. Browsers only allow a page to play sound after
 * someone clicks or presses a key on it, so the sound starts with the first
 * click (the sound button, Full screen, or anywhere on the page) and the
 * choice is remembered on this computer.
 */
export function useDisplaySound() {
  const wanted = useSyncExternalStore(subscribe, readWanted, () => true);
  const [audio, setAudio] = useState<AudioContext | null>(null);

  const unlock = useCallback(() => {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    setAudio((cur) => {
      const ctx = cur ?? new AC();
      ctx.resume().catch(() => {});
      return ctx;
    });
  }, []);

  // The first click or key press anywhere on the page turns the sound on.
  // The sound button handles its own clicks.
  useEffect(() => {
    if (!wanted || audio) return;
    const go = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-sound-toggle]")) return;
      unlock();
    };
    window.addEventListener("pointerdown", go);
    window.addEventListener("keydown", go);
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, [wanted, audio, unlock]);

  const on = wanted && audio !== null;
  const toggle = useCallback(() => {
    if (on) return writeWanted(false);
    writeWanted(true);
    unlock();
  }, [on, unlock]);

  return { audio: on ? audio : null, on, toggle };
}

export function SoundButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} data-sound-toggle
      className={cn("flex items-center gap-2 rounded-full px-3 py-1.5 text-[1.6vh] hover:bg-white/10", on ? "text-steel hover:text-paper" : "bg-white/10 text-paper")}
      title={on ? "Turn sound off" : "Turn sound on"}>
      {on ? <Volume2 className="size-[2.4vh]" aria-hidden /> : <VolumeX className="size-[2.4vh]" aria-hidden />}
      <span>{on ? "Sound on" : "Tap for sound"}</span>
    </button>
  );
}
