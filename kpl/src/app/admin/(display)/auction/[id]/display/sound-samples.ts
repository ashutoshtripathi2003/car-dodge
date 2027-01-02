/**
 * Real recordings bundled with the site (public/sounds, all CC0: see
 * public/sounds/CREDITS.md). Loaded once per audio context, then scheduled
 * precisely with the Web Audio API alongside the built-in sounds.
 */
export const SAMPLE_FILES = {
  gavel: "/sounds/sold-gavel.mp3",
  register: "/sounds/sold-register.mp3",
  popper: "/sounds/sold-popper.mp3",
  applause: "/sounds/sold-applause.mp3",
  engineStart: "/sounds/garage-engine-start.mp3",
  skid: "/sounds/garage-skid.mp3",
  horn: "/sounds/garage-horn.mp3",
  stamp: "/sounds/garage-stamp.mp3",
  clang: "/sounds/garage-clang.mp3",
} as const;

export type SampleName = keyof typeof SAMPLE_FILES;
export type Samples = Partial<Record<SampleName, AudioBuffer>>;

const cache = new WeakMap<BaseAudioContext, Promise<Samples>>();

/** Load and decode every recording. A file that fails to load is left out; the built-in sound plays instead. */
export function loadSamples(ctx: BaseAudioContext, base = ""): Promise<Samples> {
  let p = cache.get(ctx);
  if (!p) {
    p = Promise.all(Object.entries(SAMPLE_FILES).map(async ([name, url]) => {
      try {
        const res = await fetch(base + url);
        if (!res.ok) return null;
        return [name, await ctx.decodeAudioData(await res.arrayBuffer())] as const;
      } catch {
        return null;
      }
    })).then((list) => Object.fromEntries(list.filter((x) => x !== null)) as Samples);
    cache.set(ctx, p);
  }
  return p;
}

/** Play a recording at context time `at`. */
export function playSample(ctx: BaseAudioContext, out: AudioNode, buf: AudioBuffer | undefined, at: number, gain = 1, rate = 1) {
  if (!buf) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(out);
  src.start(at);
  return g;
}
