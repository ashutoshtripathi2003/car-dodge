"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { DisplaySounds, SoundSlot } from "@/lib/display-sounds";
import { loadSamples, type Samples } from "./sound-samples";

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

const MUSIC_VOLUME = 0.55;
const MUSIC_DUCKED = 0.15;

/** What the garage scene needs to play sound. */
export type SceneSound = {
  /** For the built-in sounds. */
  ctx: AudioContext;
  /** Uploaded recordings, ready to play. A slot without one uses the built-in sound. */
  clips: Partial<Record<Exclude<SoundSlot, "music">, HTMLAudioElement>>;
  /** Real recordings bundled with the site, once loaded. */
  samples: Samples;
  /** Turn the background music down while the scene plays. */
  duck: (on: boolean) => void;
};

/** Fade an audio element's volume to a level over about `ms`. Returns a function that stops the fade. */
export function fadeTo(el: HTMLAudioElement, level: number, ms = 400, then?: () => void) {
  const from = el.volume;
  const steps = Math.max(1, Math.round(ms / 40));
  let i = 0;
  const t = window.setInterval(() => {
    i++;
    el.volume = Math.min(1, Math.max(0, from + ((level - from) * i) / steps));
    if (i >= steps) { window.clearInterval(t); then?.(); }
  }, 40);
  return () => window.clearInterval(t);
}

/**
 * Sound on the big screen. Browsers only allow a page to play sound after
 * someone clicks or presses a key on it, so the sound starts with the first
 * click (the sound button, Full screen, or anywhere on the page) and the
 * choice is remembered on this computer.
 *
 * `urls` are the recordings uploaded in Settings: background music, and clips
 * for parts of the garage scene.
 */
export function useDisplaySound(urls: DisplaySounds) {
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

  // The uploaded garage clips, loaded once sound is on.
  const { truck, horn, stamp, shutter_up, shutter_down, music: musicUrl } = urls;
  const clips = useMemo(() => {
    const out: SceneSound["clips"] = {};
    if (!on) return out; // Also keeps this off the server: sound is never on there.
    for (const [k, u] of Object.entries({ truck, horn, stamp, shutter_up, shutter_down })) {
      if (!u) continue;
      const el = new Audio(u);
      el.preload = "auto";
      out[k as keyof SceneSound["clips"]] = el;
    }
    return out;
  }, [on, truck, horn, stamp, shutter_up, shutter_down]);
  useEffect(() => () => Object.values(clips).forEach((el) => el.pause()), [clips]);

  // Background music: loops while sound is on.
  const music = useRef<HTMLAudioElement | null>(null);
  const ducked = useRef(false);
  const stopFade = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!on || !musicUrl) return;
    const el = new Audio(musicUrl);
    el.loop = true;
    el.preload = "auto";
    el.volume = 0;
    music.current = el;
    el.play().then(() => { stopFade.current = fadeTo(el, ducked.current ? MUSIC_DUCKED : MUSIC_VOLUME, 1200); }).catch(() => {});
    return () => {
      stopFade.current?.();
      music.current = null;
      fadeTo(el, 0, 300, () => el.pause());
    };
  }, [on, musicUrl]);

  const duck = useCallback((down: boolean) => {
    ducked.current = down;
    const el = music.current;
    if (!el) return;
    stopFade.current?.();
    stopFade.current = fadeTo(el, down ? MUSIC_DUCKED : MUSIC_VOLUME, down ? 300 : 1200);
  }, []);

  // The bundled recordings, loaded once sound is on.
  const [samples, setSamples] = useState<Samples>({});
  useEffect(() => {
    if (!audio) return;
    let live = true;
    loadSamples(audio).then((s) => { if (live) setSamples(s); });
    return () => { live = false; };
  }, [audio]);

  const scene = useMemo<SceneSound | null>(() => (on && audio ? { ctx: audio, clips, samples, duck } : null), [on, audio, clips, samples, duck]);
  return { scene, on, toggle, hasMusic: Boolean(musicUrl) };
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
