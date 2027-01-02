/**
 * The sound of a sale on the big screen: the auctioneer's gavel, with a deep
 * boom under it. Uses the bundled gavel recording when it has loaded, and a
 * sound made in the browser when it has not.
 */
import { playSample, type Samples } from "./sound-samples";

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

/** A short envelope on a gain node: quick attack, exponential decay. */
function hit(g: GainNode, at: number, peak: number, decay: number) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
}

/** A knock made in the browser: a low thump and a wooden slap. */
function knock(ctx: BaseAudioContext, out: AudioNode, at: number) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(150, at);
  o.frequency.exponentialRampToValueAtTime(48, at + 0.18);
  const g = ctx.createGain();
  hit(g, at, 0.7, 0.3);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.35);
  const n = ctx.createBufferSource();
  n.buffer = noise(ctx);
  n.start(at);
  n.stop(at + 0.15);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1800;
  const ng = ctx.createGain();
  hit(ng, at, 0.35, 0.1);
  n.connect(bp).connect(ng).connect(out);
}

/** A deep boom under the gavel. */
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

/** The gavel as the SOLD card lands. Returns the master gain. */
export function scheduleSoldSound(ctx: BaseAudioContext, out: AudioNode, t0: number, samples: Samples, volume = 0.9) {
  const master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 4;
  master.connect(comp).connect(out);
  const bang = t0 + 0.2;
  if (!playSample(ctx, master, samples.gavel, bang, 1)) knock(ctx, master, bang);
  boom(ctx, master, bang);
  return master;
}
