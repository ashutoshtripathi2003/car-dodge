/**
 * Sound for the garage truck scene, made in the browser with the Web Audio
 * API: no sound files. Times match the animation in garage-run.tsx (seconds
 * from the start of the scene).
 *
 * Plain functions on a BaseAudioContext, so the same code plays live on the
 * big screen and can be rendered offline for checking.
 */

/** Seconds from the start of the scene at which each part happens. */
import { playSample, type Samples } from "./sound-samples";

export const GARAGE_CUES = {
  driveIn: [0.2, 1.5],
  horn: 1.6,
  pop: 1.45,
  stamp: 2.05,
  fly: [2.9, 3.7],
  land: 3.7,
  shutterUp: [4.0, 5.0],
  driveInside: [5.0, 6.5],
  shutterDown: [6.55, 7.4],
  clang: 7.4,
  padlock: 7.82,
} as const;

/** White noise, made once per context. */
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext) {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

function noiseSource(ctx: BaseAudioContext, at: number, dur: number) {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  src.loop = true;
  src.start(at);
  src.stop(at + dur + 0.05);
  return src;
}

/** A short envelope on a gain node: quick attack, exponential decay. */
function hit(g: GainNode, at: number, peak: number, decay: number) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
}

/** The truck engine: a low, pulsing rumble that revs while the truck moves. */
function engine(ctx: BaseAudioContext, out: AudioNode, t0: number, level = 1) {
  const start = t0 + 0.05;
  const end = t0 + 6.9;
  const rpm = ctx.createConstantSource(); // base frequency in Hz, automated below
  const f = rpm.offset;
  f.setValueAtTime(34, start);
  // Start-up, then rev as it drives in, idle while the photo loads, rev again, die away.
  f.linearRampToValueAtTime(52, t0 + 0.35);
  f.linearRampToValueAtTime(68, t0 + 1.1);
  f.linearRampToValueAtTime(36, t0 + 1.7);
  f.setValueAtTime(36, t0 + 4.9);
  f.linearRampToValueAtTime(60, t0 + 5.5);
  f.linearRampToValueAtTime(44, t0 + 6.5);
  f.linearRampToValueAtTime(28, end);

  const mix = ctx.createGain();
  mix.gain.value = 0.5;
  for (const [type, mul, detune] of [["sawtooth", 1, 0], ["sawtooth", 1.01, 7], ["square", 0.5, 0]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = 0;
    o.detune.value = detune;
    const scale = ctx.createGain();
    scale.gain.value = mul;
    rpm.connect(scale).connect(o.frequency);
    o.connect(mix);
    o.start(start);
    o.stop(end + 0.1);
  }
  // Cylinder firing: amplitude pulses at about a third of the base frequency.
  const pulse = ctx.createGain();
  pulse.gain.value = 0.6;
  const lfo = ctx.createOscillator();
  lfo.type = "square";
  lfo.frequency.value = 0;
  const lfoScale = ctx.createGain();
  lfoScale.gain.value = 0.33;
  rpm.connect(lfoScale).connect(lfo.frequency);
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.4;
  lfo.connect(lfoDepth).connect(pulse.gain);
  lfo.start(start);
  lfo.stop(end + 0.1);

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(260, start);
  lp.frequency.linearRampToValueAtTime(700, t0 + 1.1);
  lp.frequency.linearRampToValueAtTime(300, t0 + 1.7);
  lp.frequency.setValueAtTime(300, t0 + 4.9);
  lp.frequency.linearRampToValueAtTime(600, t0 + 5.5);
  // Muffled once the truck is inside.
  lp.frequency.linearRampToValueAtTime(180, t0 + 6.6);
  lp.Q.value = 1.5;

  const vol = ctx.createGain();
  const lvl = ctx.createGain();
  lvl.gain.value = level;
  vol.gain.setValueAtTime(0.0001, start);
  vol.gain.exponentialRampToValueAtTime(0.5, t0 + 0.3);
  vol.gain.linearRampToValueAtTime(0.42, t0 + 1.1);
  vol.gain.linearRampToValueAtTime(0.28, t0 + 1.8);
  vol.gain.setValueAtTime(0.28, t0 + 4.9);
  vol.gain.linearRampToValueAtTime(0.42, t0 + 5.5);
  vol.gain.linearRampToValueAtTime(0.18, t0 + 6.6);
  vol.gain.exponentialRampToValueAtTime(0.0001, end);

  rpm.start(start);
  rpm.stop(end + 0.1);
  mix.connect(pulse).connect(lp).connect(vol).connect(lvl).connect(out);

  // Tyres on the road while moving.
  for (const [a, b] of [GARAGE_CUES.driveIn, GARAGE_CUES.driveInside]) {
    const n = noiseSource(ctx, t0 + a, b - a);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 900;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.05, t0 + a + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + b);
    n.connect(bp).connect(g).connect(out);
  }
}

/** Two short honks. */
function horn(ctx: BaseAudioContext, out: AudioNode, at: number) {
  for (const s of [0, 0.22]) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at + s);
    g.gain.exponentialRampToValueAtTime(0.16, at + s + 0.02);
    g.gain.setValueAtTime(0.16, at + s + 0.13);
    g.gain.exponentialRampToValueAtTime(0.0001, at + s + 0.18);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2200;
    for (const freq of [392, 494]) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = freq;
      o.connect(lp);
      o.start(at + s);
      o.stop(at + s + 0.2);
    }
    lp.connect(g).connect(out);
  }
}

/** A soft pop as the photo appears. */
function pop(ctx: BaseAudioContext, out: AudioNode, at: number) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(520, at);
  o.frequency.exponentialRampToValueAtTime(1100, at + 0.08);
  const g = ctx.createGain();
  hit(g, at, 0.18, 0.16);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.2);
}

/** The padlock snapping shut on the door: two quick metal clicks. */
function padlock(ctx: BaseAudioContext, out: AudioNode, at: number) {
  for (const [dt, peak] of [[0, 0.5], [0.07, 0.35]] as const) {
    const n = noiseSource(ctx, at + dt, 0.05);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 3200;
    bp.Q.value = 4;
    const g = ctx.createGain();
    hit(g, at + dt, peak, 0.035);
    n.connect(bp).connect(g).connect(out);
  }
  metal(ctx, out, at + 0.07, 0.05, 0.35, [1850, 2960]);
}

/** The rubber stamp: a low thump and a paper slap. */
function stamp(ctx: BaseAudioContext, out: AudioNode, at: number) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(150, at);
  o.frequency.exponentialRampToValueAtTime(48, at + 0.18);
  const g = ctx.createGain();
  hit(g, at, 0.7, 0.3);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.35);
  const n = noiseSource(ctx, at, 0.12);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1800;
  const ng = ctx.createGain();
  hit(ng, at, 0.35, 0.1);
  n.connect(bp).connect(ng).connect(out);
}

/** Air as the photo flies down to the truck. */
function whoosh(ctx: BaseAudioContext, out: AudioNode, a: number, b: number) {
  const n = noiseSource(ctx, a, b - a);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(600, a);
  bp.frequency.exponentialRampToValueAtTime(2600, b);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, a);
  g.gain.exponentialRampToValueAtTime(0.22, a + (b - a) * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, b + 0.05);
  n.connect(bp).connect(g).connect(out);
}

/** The photo landing on the metal truck bed. */
function clunk(ctx: BaseAudioContext, out: AudioNode, at: number) {
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(120, at);
  o.frequency.exponentialRampToValueAtTime(70, at + 0.15);
  const g = ctx.createGain();
  hit(g, at, 0.5, 0.22);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.25);
  metal(ctx, out, at, 0.12, 0.35, [610, 1290, 2070]);
}

/** A roller shutter: fast rattling clicks over a rolling hum. */
function shutter(ctx: BaseAudioContext, out: AudioNode, a: number, b: number, up: boolean) {
  const rate = 26; // slats per second
  const count = Math.floor((b - a) * rate);
  for (let i = 0; i < count; i++) {
    const at = a + i / rate + (Math.random() - 0.5) * 0.008;
    const n = noiseSource(ctx, at, 0.03);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    // Pitch rises as the shutter opens and falls as it closes.
    bp.frequency.value = (up ? 1500 + i * 18 : 2300 - i * 18) * (0.9 + Math.random() * 0.2);
    bp.Q.value = 2.5;
    const g = ctx.createGain();
    hit(g, at, 1.1 + Math.random() * 0.4, 0.035);
    n.connect(bp).connect(g).connect(out);
  }
  const n = noiseSource(ctx, a, b - a);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 380;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, a);
  g.gain.exponentialRampToValueAtTime(0.35, a + 0.15);
  g.gain.setValueAtTime(0.35, b - 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, b);
  n.connect(lp).connect(g).connect(out);
}

/** Ringing metal: a few inharmonic tones that decay. */
function metal(ctx: BaseAudioContext, out: AudioNode, at: number, peak: number, decay: number, freqs: number[]) {
  freqs.forEach((freq, i) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq;
    const g = ctx.createGain();
    hit(g, at, peak / (i + 1), decay * (1 - i * 0.15));
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + decay + 0.05);
  });
}

/** The shutter hitting the ground. */
function clang(ctx: BaseAudioContext, out: AudioNode, at: number) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(95, at);
  o.frequency.exponentialRampToValueAtTime(55, at + 0.25);
  const g = ctx.createGain();
  hit(g, at, 0.6, 0.35);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.4);
  metal(ctx, out, at, 0.2, 1.1, [347, 731, 1187, 1693, 2411]);
  const n = noiseSource(ctx, at, 0.2);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2500;
  const ng = ctx.createGain();
  hit(ng, at, 0.25, 0.18);
  n.connect(hp).connect(ng).connect(out);
}

/**
 * Schedule the whole scene's sound on `out`, starting at context time `t0`.
 * Returns the master gain: disconnect it to silence the scene early.
 */
/** Parts of the built-in sound that an uploaded recording can replace. */
export type GaragePart = "truck" | "horn" | "stamp" | "shutter_up" | "shutter_down";

export function scheduleGarageSound(ctx: BaseAudioContext, out: AudioNode, t0: number, volume = 0.8, skip: ReadonlySet<GaragePart> = new Set(), samples: Samples = {}) {
  const master = ctx.createGain();
  master.gain.value = volume;
  // Keep the loudest moments from clipping.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 4;
  master.connect(comp).connect(out);
  const c = GARAGE_CUES;
  if (!skip.has("truck")) {
    // A real engine starting, with the built-in rumble underneath for the drive.
    const real = playSample(ctx, master, samples.engineStart, t0, 0.9);
    engine(ctx, master, t0, real ? 0.6 : 1);
    // Tyres squeal as the truck brakes to a stop.
    playSample(ctx, master, samples.skid, t0 + 1.12, 0.45);
  }
  pop(ctx, master, t0 + c.pop);
  if (!skip.has("horn")) {
    if (samples.horn) playSample(ctx, master, samples.horn, t0 + c.horn, 0.8);
    else horn(ctx, master, t0 + c.horn);
  }
  if (!skip.has("stamp")) {
    if (samples.stamp) playSample(ctx, master, samples.stamp, t0 + c.stamp, 1);
    else stamp(ctx, master, t0 + c.stamp);
  }
  whoosh(ctx, master, t0 + c.fly[0], t0 + c.fly[1]);
  clunk(ctx, master, t0 + c.land);
  if (!skip.has("shutter_up")) shutter(ctx, master, t0 + c.shutterUp[0], t0 + c.shutterUp[1], true);
  if (!skip.has("shutter_down")) {
    shutter(ctx, master, t0 + c.shutterDown[0], t0 + c.shutterDown[1], false);
    // A real metal hit as the shutter lands, over the built-in ring.
    const real = playSample(ctx, master, samples.clang, t0 + c.clang, 0.9);
    if (real) metal(ctx, master, t0 + c.clang, 0.1, 1.1, [347, 731, 1187]);
    else clang(ctx, master, t0 + c.clang);
  }
  padlock(ctx, master, t0 + c.padlock);
  return master;
}

/**
 * The SOLD moment: the auctioneer's gavel with a deep boom under it, the
 * cash register, a party popper with the confetti, and the crowd applauding.
 * A record sale gets a longer round of applause. Returns the master gain.
 */
export function scheduleSoldSound(ctx: BaseAudioContext, out: AudioNode, t0: number, samples: Samples, big = false, volume = 0.85) {
  const master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 4;
  master.connect(comp).connect(out);
  const bang = t0 + 0.2; // as the SOLD stamp lands
  if (!playSample(ctx, master, samples.gavel, bang, 1)) stamp(ctx, master, bang);
  boom(ctx, master, bang);
  playSample(ctx, master, samples.popper, t0 + 0.05, 0.6);
  playSample(ctx, master, samples.register, t0 + 0.55, 0.75);
  const clap = playSample(ctx, master, samples.applause, t0 + 0.35, big ? 0.75 : 0.55);
  if (clap && !big) {
    // A shorter round for an ordinary sale.
    clap.gain.setValueAtTime(0.55, t0 + 3.4);
    clap.gain.linearRampToValueAtTime(0.0001, t0 + 5);
  }
  if (big) playSample(ctx, master, samples.popper, t0 + 0.9, 0.5, 0.85);
  return master;
}

/** A deep, short boom for weight under a hit. */
function boom(ctx: BaseAudioContext, out: AudioNode, at: number) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(90, at);
  o.frequency.exponentialRampToValueAtTime(38, at + 0.5);
  const g = ctx.createGain();
  hit(g, at, 0.55, 0.7);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.75);
}
