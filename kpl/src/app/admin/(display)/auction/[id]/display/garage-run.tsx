"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { initials } from "@/lib/format";
import { usePlayerPhoto } from "@/components/admin/auction/live";
import { scheduleGarageSound, type GaragePart } from "./garage-sound";
import { fadeTo, type SceneSound } from "./display-sound";
import { SOUND_CUE_S } from "@/lib/display-sounds";

/**
 * The big-screen moment when a player goes to the garage (no bid):
 * a pickup truck drives in, the player's photo gets a GARAGE stamp and lands
 * on the truck bed, the garage shutter rolls up, the truck drives in and the
 * shutter comes down. Plays once, then the display returns to the board.
 *
 * Everything is placed in one stage with a fixed 17:6 shape, in percentages
 * of the stage, so the pieces line up on any screen size.
 */

/** Total length of the scene, in seconds. Keep within the display's splash time. */
export const GARAGE_RUN_S = 8.6;
const T = GARAGE_RUN_S;
/** Keyframe times for framer-motion, from seconds. */
const at = (...s: number[]) => s.map((x) => x / T);

// Layout, in % of the stage (width W, height H; W:H = 17:6).
const GROUND = 8; // road height, % of H
const RIG_W = 20; // truck width, % of W
const CARD_W = 7.5; // photo card width, % of W (= 37.5% of the truck)
const CARD_IN_RIG = 8; // photo card's left edge inside the truck, % of the truck
const STOP = 25; // where the truck waits while the photo is loaded, % of W
const INSIDE = 68; // where the truck parks inside the garage, % of W
const GARAGE_L = 62;
const GARAGE_W = 32;
// The door opening in the garage drawing (viewBox 320 x 260) is x 40-280, y 86-260.
const DOOR_L = GARAGE_L + (GARAGE_W * 40) / 320; // 66
const DOOR_W = (GARAGE_W * 240) / 320; // 24
const DOOR_H = ((GARAGE_W * 17) / 6) * (174 / 320); // 49.3, % of H
// Truck height = RIG_W of W at the drawing's 200 x 90 shape, in % of H.
const RIG_H = ((RIG_W * 17) / 6) * (90 / 200); // 25.5
// The bed top is 55.6% up the truck; the card stands on it.
const CARD_BOTTOM = GROUND + RIG_H * (50 / 90); // 22.2, % of H
const CARD_H = (CARD_W * 17) / 6; // 21.25, % of H
// Where the flying photo lands: exactly over the card on the truck bed.
const LAND_L = STOP + (RIG_W * CARD_IN_RIG) / 100;
// Where it is shown first: centred and large.
const POP_SCALE = 1.9;
const POP_L = 50 - CARD_W / 2;
const POP_B = 52 - CARD_H / 2;

export function GarageRun({ name, photoPath, category, sound, onDone }: { name: string; photoPath: string | null; category?: string; sound?: SceneSound | null; onDone?: () => void }) {
  const url = usePlayerPhoto(photoPath);
  // Hand the screen back to the board once the scene has played, with a moment on the parked truck.
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    const t = window.setTimeout(() => done.current?.(), (GARAGE_RUN_S + 0.6) * 1000);
    return () => window.clearTimeout(t);
  }, []);
  // The engine, horn, stamp and shutter sounds, in step with the scene. Uploaded
  // recordings play in place of the built-in ones. Everything stops if the scene ends early.
  // The latest sound settings, read when the scene starts. The scene's sound
  // starts once: settings that change while it plays do not restart it.
  const latest = useRef(sound);
  useEffect(() => { latest.current = sound; });
  const soundOn = Boolean(sound);
  useEffect(() => {
    const sound = latest.current;
    if (!soundOn || !sound) return;
    const { ctx, clips, samples, duck } = sound;
    duck(true);
    const parts = Object.entries(clips) as [GaragePart, HTMLAudioElement][];
    const master = scheduleGarageSound(ctx, ctx.destination, ctx.currentTime + 0.02, 0.8, new Set(parts.map(([k]) => k)), samples);
    const timers: number[] = [];
    for (const [part, el] of parts) {
      timers.push(window.setTimeout(() => {
        el.currentTime = 0;
        el.volume = 1;
        el.play().catch(() => {});
      }, SOUND_CUE_S[part] * 1000));
    }
    // The truck recording fades out once the truck is inside.
    if (clips.truck) timers.push(window.setTimeout(() => fadeTo(clips.truck!, 0, 600, () => clips.truck!.pause()), 6900));
    // Nothing runs past the end of the scene.
    timers.push(window.setTimeout(() => parts.forEach(([, el]) => fadeTo(el, 0, 400, () => el.pause())), (GARAGE_RUN_S - 0.4) * 1000));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      window.setTimeout(() => master.disconnect(), 300);
      parts.forEach(([, el]) => { if (!el.paused) fadeTo(el, 0, 250, () => el.pause()); });
      duck(false);
    };
  }, [soundOn]);
  return (
    <motion.div
      className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-ink"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: "easeInOut" }}
      role="status" aria-live="assertive" aria-label={`${name}: no bid, sent to the garage`}
    >
      <div className="relative mb-[2vh] text-center">
        <p className="font-display text-[7vh] font-black leading-none">{name}</p>
        <p className="mt-[1.2vh] text-[2.8vh] text-steel">No bid. Off to the garage, back after the rest of {category ?? "the category"}.</p>
      </div>

      <div className="relative w-[min(96vw,170vh)] overflow-hidden" style={{ aspectRatio: "17 / 6", maskImage: "linear-gradient(to right, transparent, black 7%, black 93%, transparent)" }} aria-hidden>
        <style>{SCENE_CSS}</style>
        {/* A small jolt when the stamp hits and when the shutter slams down. */}
        <div className="absolute inset-0" style={{ animation: "kpl-g-shake 0.3s linear 2.15s 1, kpl-g-shake 0.3s linear 7.4s 1" }}>
        {/* The camera: close on the photo, pulls back for the drive, then leans in on the garage. */}
        <div className="absolute inset-0" style={{ animation: `kpl-g-camera ${T}s linear forwards` }}>
        <Backdrop />
        <Road />
        {/* Warm light from the open garage falls on the road. */}
        <div className="absolute opacity-0" style={{ left: `${DOOR_L - 5}%`, width: `${DOOR_W + 10}%`, bottom: 0, height: `${GROUND + 4}%`, background: "radial-gradient(60% 100% at 50% 0%, rgba(255,205,130,0.45), transparent 75%)",
          animation: "kpl-g-spill 3.2s linear 4.2s forwards" }} />

        {/* Inside of the garage, behind the truck. */}
        <div className="absolute bg-gradient-to-b from-[#020308] to-[#0b1124]" style={{ left: `${DOOR_L}%`, width: `${DOOR_W}%`, bottom: `${GROUND}%`, height: `${DOOR_H}%` }}>
          <div className="absolute inset-x-0 bottom-0 h-[18%] bg-gradient-to-t from-white/[0.06] to-transparent" />
          {/* The light inside comes on as the shutter opens. */}
          <div className="absolute inset-0 opacity-0" style={{ background: "radial-gradient(70% 80% at 50% 0%, rgba(255,214,140,0.42), transparent 72%)", animation: "kpl-g-on 0.6s ease-out 4.3s forwards" }} />
          <div className="absolute left-1/2 top-[3%] h-[3%] w-[30%] -translate-x-1/2 rounded-full bg-[#ffe2a8] shadow-[0_0_2vh_0.6vh_rgba(255,214,140,0.6)]" />
        </div>

        {/* The truck, with the photo on its bed once it has landed. */}
        <motion.div
          className="absolute"
          style={{ width: `${RIG_W}%`, bottom: `${GROUND}%`, transformOrigin: "50% 100%" }}
          initial={{ left: "-25%" }}
          animate={{
            left: ["-25%", "-25%", `${STOP}%`, `${STOP}%`, `${INSIDE}%`, `${INSIDE}%`],
            scale: [1, 1, 1, 1, 0.8, 0.8],
            y: ["0%", "0%", "0%", "0%", "-6%", "-6%"],
            filter: ["brightness(1)", "brightness(1)", "brightness(1)", "brightness(1)", "brightness(0.5)", "brightness(0.5)"],
          }}
          transition={{ duration: T, times: at(0, 0.2, 1.5, 5.0, 6.5, T), ease: ["linear", "easeOut", "linear", "easeInOut", "linear"] }}
        >
          <motion.div
            className="absolute"
            style={{ left: `${CARD_IN_RIG}%`, width: `${(CARD_W / RIG_W) * 100}%`, bottom: `${(50 / 90) * 100}%` }}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0, 1, 1] }}
            transition={{ duration: T, times: at(0, 3.69, 3.7, T), ease: "easeInOut" }}
          >
            <PhotoCard url={url} name={name} stamped />
          </motion.div>
          <div className="absolute -bottom-[7%] left-[2%] h-[12%] w-[96%] rounded-[50%] bg-black/60 blur-[0.6vh]" />
          <Exhaust />
          <Headlight />
          <BrakeLight />
          <Dust />
          {/* A small bounce as the photo lands. */}
          <motion.div animate={{ y: ["0%", "0%", "4%", "0%", "0%"] }} transition={{ duration: T, times: at(0, 3.65, 3.8, 4.0, T), ease: "easeInOut" }}>
            {/* The body rocks on its springs while it drives and idles. */}
            <div style={{ animation: BOB }}>
              <Truck />
            </div>
          </motion.div>
        </motion.div>

        {/* The front of the garage, over the truck so it drives in behind the door frame. */}
        <div className="absolute" style={{ left: `${GARAGE_L}%`, width: `${GARAGE_W}%`, bottom: `${GROUND}%` }}>
          <GarageFront />
        </div>

        {/* The shutter: up at 4 s, down again once the truck is inside. */}
        <div className="absolute overflow-hidden" style={{ left: `${DOOR_L}%`, width: `${DOOR_W}%`, bottom: `${GROUND}%`, height: `${DOOR_H}%` }}>
          <motion.div
            className="absolute inset-0"
            data-shutter
            initial={{ y: "0%" }}
            animate={{ y: ["0%", "0%", "-96%", "-96%", "0%", "0%"] }}
            transition={{ duration: T, times: at(0, 4.0, 5.0, 6.55, 7.4, T), ease: ["linear", "easeInOut", "linear", "easeIn", "linear"] }}
          >
            <Shutter />
          </motion.div>
        </div>
        {/* The roller drum the shutter winds into. */}
        <div className="absolute rounded-[0.5vh] bg-gradient-to-b from-[#3a4c8a] via-[#1c2a5c] to-[#0a1330] shadow-[0_0.6vh_1vh_rgba(0,0,0,0.5)]"
          style={{ left: `${DOOR_L - 0.6}%`, width: `${DOOR_W + 1.2}%`, bottom: `${GROUND + DOOR_H - 2.2}%`, height: "4.4%" }} />
        {/* Sparks and a padlock once it is shut. */}
        <Sparks />
        <Padlock />

        {/* The photo: pops up large, gets stamped, then flies onto the truck bed. */}
        <motion.div
          className="absolute"
          style={{ width: `${CARD_W}%` }}
          initial={{ opacity: 0, scale: 0, left: `${POP_L}%`, bottom: `${POP_B}%` }}
          animate={{
            opacity: [0, 0, 1, 1, 1, 1, 0],
            scale: [0, 0, POP_SCALE, POP_SCALE, 1.35, 1, 1],
            left: [`${POP_L}%`, `${POP_L}%`, `${POP_L}%`, `${POP_L}%`, `${(POP_L + LAND_L) / 2}%`, `${LAND_L}%`, `${LAND_L}%`],
            bottom: [`${POP_B}%`, `${POP_B}%`, `${POP_B}%`, `${POP_B}%`, `${POP_B + 8}%`, `${CARD_BOTTOM}%`, `${CARD_BOTTOM}%`],
            rotate: [0, 0, -3, -3, -14, 0, 0],
          }}
          transition={{ duration: T, times: at(0, 1.4, 1.9, 2.9, 3.3, 3.7, 3.71), ease: ["linear", "backOut", "linear", "easeOut", "easeIn", "linear"] }}
        >
          <PhotoCard url={url} name={name} stamped stampDelay={2.05} />
        </motion.div>

        {/* The stamp hits: a ring and a flash. */}
        <div className="absolute aspect-square rounded-full border-[0.7vh] border-danger opacity-0"
          style={{ left: "50%", bottom: "52%", width: `${CARD_W * POP_SCALE * 1.15}%`, animation: "kpl-g-ring 0.6s ease-out 2.15s forwards" }} />
        <div className="absolute inset-0 bg-white opacity-0" style={{ animation: "kpl-g-flash 0.35s ease-out 2.15s forwards" }} />

        {/* Parked. */}
        <p
          className="absolute flex max-w-[44%] items-center gap-[0.8vw] whitespace-nowrap rounded-[1.2vh] border-[0.3vh] border-white/80 bg-[#1d4ed8] py-[0.7vh] pl-[0.5vw] pr-[1.2vw] font-display text-[3vh] font-black text-paper opacity-0 shadow-[0_0.8vh_2vh_rgba(0,0,0,0.5)]"
          style={{ left: `${DOOR_L + DOOR_W / 2 - 4}%`, bottom: "84%", animation: "kpl-g-pill 0.45s ease-out 7.45s forwards" }}
        >
          {/* A parking sign. */}
          <span aria-hidden className="grid size-[4.4vh] shrink-0 place-items-center rounded-[0.8vh] bg-white text-[3.4vh] leading-none text-[#1d4ed8]">P</span>
          <span className="truncate">{name} is parked</span>
        </p>
        </div>
        </div>
      </div>
    </motion.div>
  );
}

/** When the truck is driving, in seconds (the rest of the time it waits with the engine running). */
const DRIVES: [number, number][] = [[0.2, 1.5], [5.0, 6.5]];
const driving = (t: number) => DRIVES.some(([a, b]) => t >= a && t <= b);
const ENGINE_OFF = 6.9;

/**
 * The scene's lights, smoke and jolts, as CSS animations with exact start
 * times (seconds after the scene appears). The truck, photo and shutter move
 * with framer-motion above.
 */
const SCENE_CSS = `
@keyframes kpl-g-shake { 0%,100% { transform: translateX(0) } 20% { transform: translateX(-0.55%) } 40% { transform: translateX(0.45%) } 60% { transform: translateX(-0.3%) } 80% { transform: translateX(0.15%) } }
@keyframes kpl-g-spill { 0% { opacity: 0 } 25% { opacity: 1 } 73% { opacity: 1 } 100% { opacity: 0 } }
@keyframes kpl-g-on { from { opacity: 0 } to { opacity: 1 } }
@keyframes kpl-g-ring { 0% { opacity: 0.95; transform: translate(-50%, 50%) scale(0.7) } 100% { opacity: 0; transform: translate(-50%, 50%) scale(2) } }
@keyframes kpl-g-flash { 0% { opacity: 0.18 } 100% { opacity: 0 } }
@keyframes kpl-g-pill { 0% { opacity: 0; transform: translate(-50%, 0.8vh) scale(0.6) } 60% { opacity: 1; transform: translate(-50%, -0.4vh) scale(1.12) } 100% { opacity: 1; transform: translate(-50%, 0) scale(1) } }
@keyframes kpl-g-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-1.6%) } }
@keyframes kpl-g-idle { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-0.5%) } }
@keyframes kpl-g-beam { 0% { opacity: 0 } 5% { opacity: 0.9 } 92% { opacity: 0.9 } 100% { opacity: 0 } }
@keyframes kpl-g-brake { 0% { opacity: 0 } 20% { opacity: 0.9 } 65% { opacity: 0.9 } 100% { opacity: 0 } }
@keyframes kpl-g-puff { 0% { opacity: 0; transform: translate(0, 0) scale(0.3) } 30% { opacity: 0.4; transform: translate(var(--x1), -50%) scale(1.2) } 100% { opacity: 0; transform: translate(var(--x2), -150%) scale(2.2) } }
@keyframes kpl-g-dust { 0% { opacity: 0; transform: translate(0, 0) scale(0.3) } 30% { opacity: 0.55; transform: translate(var(--x1), var(--y1)) scale(1.3) } 100% { opacity: 0; transform: translate(var(--x2), var(--y2)) scale(2) } }
@keyframes kpl-g-camera { 0% { transform: scale(1.16) } 17% { transform: scale(1.16); animation-timing-function: ease-in-out } 34% { transform: scale(1) } 76% { transform: scale(1); animation-timing-function: ease-in-out } 100% { transform: translateX(-3.5%) scale(1.09) } }
@keyframes kpl-g-neon { 0% { opacity: 0.12 } 8% { opacity: 1 } 14% { opacity: 0.2 } 24% { opacity: 1 } 30% { opacity: 0.35 } 34% { opacity: 0.9 } 48% { opacity: 0.5 } 56%,100% { opacity: 1 } }
@keyframes kpl-g-beacon { 0%,100% { fill: #ffb300; filter: drop-shadow(0 0 0 rgba(255,179,0,0)) } 50% { fill: #fff0b3; filter: drop-shadow(0 0 4px rgba(255,190,40,0.95)) } }
@keyframes kpl-g-spark { 0% { opacity: 1; transform: translate(0, 0) scale(1.3) } 70% { opacity: 1 } 100% { opacity: 0; transform: translate(var(--sx), var(--sy)) scale(0.6) } }
@keyframes kpl-g-lock { 0% { opacity: 0; transform: translate(-50%, -260%) rotate(0deg) } 30% { opacity: 1; transform: translate(-50%, 0) rotate(0deg) } 45% { transform: translate(-50%, -12%) rotate(-14deg) } 62% { transform: translate(-50%, 0) rotate(9deg) } 78% { transform: translate(-50%, 0) rotate(-4deg) } 100% { opacity: 1; transform: translate(-50%, 0) rotate(0deg) } }
@keyframes kpl-g-twinkle { 0%,100% { opacity: 0.25 } 50% { opacity: 0.9 } }
`;

/** The truck body rocks on its springs: hard while driving, gently while it idles. */
const BOB = [
  "kpl-g-bob 0.18s linear 0.2s 7",
  "kpl-g-idle 0.18s linear 1.46s 19",
  "kpl-g-bob 0.18s linear 5s 8",
  "kpl-g-idle 0.18s linear 6.44s 2",
].join(", ");

/** The roof beacon flashes while the engine runs. */
const BEACON = "kpl-g-beacon 0.5s linear 0s 14";

/** Sparks from the foot of the shutter as it slams down. */
const SPARKS = Array.from({ length: 16 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (2 + ((i * 37) % 90) / 10), y: -(3 + ((i * 53) % 90) / 10), d: 0.55 + (i % 4) * 0.1 }));
function Sparks() {
  return (
    <div className="absolute" style={{ left: `${DOOR_L + DOOR_W / 2}%`, bottom: `${GROUND}%`, width: 0, height: 0 }}>
      {SPARKS.map((p, i) => (
        <span key={i} className="absolute bottom-0 size-[0.7vh] rounded-full bg-[#fff1b8] opacity-0 shadow-[0_0_1vh_0.4vh_rgba(255,190,60,0.95)]"
          style={{ left: `${(i - 8) * 1.8}vh`, animation: `kpl-g-spark ${p.d}s cubic-bezier(0.2, 0.7, 0.4, 1) 7.38s forwards`, ["--sx" as string]: `${p.x}vh`, ["--sy" as string]: `${p.y}vh` }} />
      ))}
    </div>
  );
}

/** A padlock drops onto the shut garage door and swings. */
function Padlock() {
  return (
    <div className="absolute opacity-0" style={{ left: `${DOOR_L + DOOR_W / 2}%`, bottom: `${GROUND + 2.2}%`, width: "2.6%", transformOrigin: "50% 0%", animation: "kpl-g-lock 0.9s ease-out 7.55s forwards" }}>
      <svg viewBox="0 0 40 52" className="block w-full drop-shadow-[0_0.6vh_0.6vh_rgba(0,0,0,0.6)]">
        <path d="M10 22 V14 A10 10 0 0 1 30 14 V22" fill="none" stroke="#c3cbe0" strokeWidth="5" />
        <rect x="3" y="20" width="34" height="30" rx="5" fill="#d4a537" />
        <rect x="3" y="20" width="34" height="8" rx="4" fill="#f3d27a" />
        <circle cx="20" cy="35" r="3.6" fill="#3a2a05" />
        <rect x="18.6" y="36" width="2.8" height="7" rx="1" fill="#3a2a05" />
      </svg>
    </div>
  );
}

/** Puffs of exhaust smoke from the back of the truck while the engine runs. */
function Exhaust() {
  const puffs: number[] = [];
  for (let t = 0.1; t < ENGINE_OFF - 0.6; t += driving(t) ? 0.22 : 0.45) puffs.push(+t.toFixed(2));
  return (
    <div className="absolute -left-[3%] bottom-[24%] size-[7%]">
      {puffs.map((d) => (
        <span key={d} className="absolute inset-0 rounded-full bg-[#c7cee0] opacity-0 blur-[0.4vh]"
          style={{ animation: `kpl-g-puff 1.2s ease-out ${d}s forwards`, ["--x1" as string]: "-90%", ["--x2" as string]: driving(d) ? "-260%" : "-140%" }} />
      ))}
    </div>
  );
}

/** Headlight beam ahead of the truck. */
function Headlight() {
  return (
    <div className="absolute bottom-[22%] left-[97%] h-[55%] w-[55%] opacity-0 mix-blend-screen"
      style={{ background: "linear-gradient(to right, rgba(255,243,201,0.5), rgba(255,243,201,0))", clipPath: "polygon(0 38%, 100% 0, 100% 100%, 0 62%)", animation: "kpl-g-beam 6.7s linear forwards" }} />
  );
}

/** The brake light glows as the truck slows down. */
function BrakeLight() {
  return (
    <div className="absolute -left-[3%] bottom-[30%] h-[22%] w-[7%] rounded-full bg-[#ff3b3b] opacity-0 blur-[1vh]"
      style={{ animation: "kpl-g-brake 0.85s linear 1.05s 1, kpl-g-brake 0.6s linear 6.1s 1" }} />
  );
}

/** Dust from the tyres when the truck brakes. */
function Dust() {
  return (
    <>
      {[21, 80].flatMap((cx) => [0, 1, 2].map((k) => (
        <span key={`${cx}-${k}`} className="absolute bottom-0 aspect-square w-[9%] rounded-full bg-[#8d8570] opacity-0 blur-[0.5vh]"
          style={{ left: `${cx - 4.5}%`, animation: `kpl-g-dust ${1.1 + k * 0.1}s ease-out ${1.25 + k * 0.06}s forwards`,
            ["--x1" as string]: `${-40 - k * 45}%`, ["--y1" as string]: `${-20 - k * 15}%`, ["--x2" as string]: `${-90 - k * 70}%`, ["--y2" as string]: `${-60 - k * 20}%` }} />
      )))}
    </>
  );
}

/** Night sky behind the scene: stars, a town skyline and two stadium floodlights. */
const STARS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 37.7) % 100, y: (i * 23.3) % 48, r: i % 5 === 0 ? 0.3 : 0.18, d: 1.6 + (i % 7) * 0.45 }));
function Backdrop() {
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 bg-gradient-to-b from-[#04071a] via-[#081130] to-[#0e1a45]" />
      {STARS.map((st, i) => (
        <span key={i} className="absolute rounded-full bg-white opacity-25" style={{ left: `${st.x}%`, top: `${st.y}%`, width: `${st.r}%`, aspectRatio: "1", animation: `kpl-g-twinkle ${st.d}s ease-in-out ${(i % 5) * 0.3}s infinite` }} />
      ))}
      {/* The moon. */}
      <div className="absolute aspect-square w-[4.5%] rounded-full bg-[#f4efd9] shadow-[0_0_4vh_1.2vh_rgba(244,239,217,0.35)]" style={{ left: "28%", top: "7%" }}>
        <span className="absolute left-[22%] top-[30%] size-[22%] rounded-full bg-[#d9d2b5]" />
        <span className="absolute left-[58%] top-[56%] size-[14%] rounded-full bg-[#d9d2b5]" />
      </div>
      {/* Floodlights, glowing. */}
      {[9, 47].map((x) => (
        <div key={x} className="absolute" style={{ left: `${x}%`, bottom: `${GROUND}%`, width: "5%", height: "74%" }}>
          <div className="absolute left-1/2 top-[6%] h-[94%] w-[6%] -translate-x-1/2 bg-[#142153]" />
          <div className="absolute inset-x-0 top-0 h-[10%] rounded-[0.4vh] bg-[#fff3c9] shadow-[0_0_4vh_2vh_rgba(255,236,180,0.45)]" />
          <div className="absolute left-1/2 top-[8%] h-[85%] w-[420%] -translate-x-1/2 opacity-[0.07]" style={{ background: "linear-gradient(to bottom, #fff3c9, transparent)", clipPath: "polygon(45% 0, 55% 0, 100% 100%, 0 100%)" }} />
        </div>
      ))}
      {/* Town skyline. */}
      <svg viewBox="0 0 340 40" preserveAspectRatio="none" className="absolute inset-x-0 w-full" style={{ bottom: `${GROUND}%`, height: "24%" }}>
        <path d="M0 40 V26 H14 V18 H24 V28 H40 V14 H52 V22 H66 V30 H80 V20 H96 V10 H104 V24 H122 V30 H140 V16 H156 V26 H170 V12 H182 V20 H198 V30 H214 V22 H230 V8 H240 V24 H258 V30 H272 V18 H290 V26 H306 V14 H320 V28 H340 V40 Z" fill="#0b1536" />
        {[[44, 18], [45, 24], [99, 14], [172, 16], [233, 12], [234, 18], [310, 18]].map(([x, y], i) => <rect key={i} x={x} y={y} width="2" height="2" fill="#f3d27a" opacity="0.5" />)}
      </svg>
    </div>
  );
}

/** The player's photo on a white card, with the red GARAGE stamp. */
function PhotoCard({ url, name, stamped, stampDelay }: { url: string | null; name: string; stamped?: boolean; stampDelay?: number }) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-[6%] border-[3px] border-paper bg-night-3 shadow-[0_1.5vh_3vh_-1vh_rgba(0,0,0,0.8)]">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover grayscale-[40%]" />
      ) : (
        <svg viewBox="0 0 100 100" className="size-full"><text x="50" y="62" textAnchor="middle" fontSize="34" fontWeight="800" fill="#c7cee0">{initials(name)}</text></svg>
      )}
      {stamped && (
        <motion.svg
          viewBox="0 0 100 100" className="absolute inset-0 size-full"
          initial={stampDelay !== undefined ? { opacity: 0, scale: 2.6 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={stampDelay !== undefined ? { delay: stampDelay, type: "spring", stiffness: 420, damping: 16 } : undefined}
        >
          <g transform="rotate(-14 50 50)">
            <rect x="14" y="38" width="72" height="24" rx="3" fill="rgba(255,255,255,0.22)" stroke="#e5484d" strokeWidth="3.5" />
            <text x="50" y="55.5" textAnchor="middle" fontSize="14" fontWeight="900" letterSpacing="1" fill="#e5484d" fontFamily="inherit">GARAGE</text>
          </g>
        </motion.svg>
      )}
    </div>
  );
}

/** A side view of a recovery pickup truck facing right. Drawing is 200 x 90; the bed top is at y 40. */
function Truck() {
  return (
    <svg viewBox="0 0 200 90" className="block w-full overflow-visible">
      <defs>
        <linearGradient id="kpl-t-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff8f3f" /><stop offset="0.45" stopColor="#ff6a13" /><stop offset="1" stopColor="#c44a00" />
        </linearGradient>
        <linearGradient id="kpl-t-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#bfe3ff" /><stop offset="1" stopColor="#4d7fb3" />
        </linearGradient>
        <linearGradient id="kpl-t-chrome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f6fb" /><stop offset="0.5" stopColor="#9aa3bb" /><stop offset="1" stopColor="#dfe3ee" />
        </linearGradient>
      </defs>
      {/* Bed, with a rail and tie-down hooks. */}
      <path d="M4 40 H122 V64 H4 Z" fill="url(#kpl-t-body)" />
      <path d="M4 40 H122 V44 H4 Z" fill="#ffb07a" />
      <path d="M8 49 H116" stroke="#a83b00" strokeWidth="1.2" opacity="0.7" />
      {[24, 62, 100].map((x) => <rect key={x} x={x} y="36" width="3" height="5" rx="1" fill="#2a3358" />)}
      <rect x="2" y="40" width="5" height="24" rx="1" fill="#a83b00" />
      <rect x="0" y="43" width="5" height="9" rx="1.2" fill="#ff3b3b" />
      {/* Cab */}
      <path d="M116 64 V24 Q116 15 125 15 H158 L181 37 H190 Q199 37 199 46 V64 Z" fill="url(#kpl-t-body)" />
      <path d="M126 23 H155 L171 39 H126 Z" fill="url(#kpl-t-glass)" />
      <path d="M126 23 H137 L131 39 H126 Z" fill="#ffffff" opacity="0.35" />
      {/* Driver in a cap. */}
      <circle cx="150" cy="31" r="4.6" fill="#1c2340" />
      <path d="M144 29 Q150 23 156 29 Z" fill="#d4a537" />
      <path d="M143 39 Q150 33 157 39 Z" fill="#1c2340" />
      {/* Door, handle, mirror and logo. */}
      <path d="M124 41 H170 M124 41 V62 M170 41 V62" stroke="#a83b00" strokeWidth="1" fill="none" />
      <rect x="158" y="45" width="8" height="2.4" rx="1.2" fill="#ffd6b8" />
      <path d="M170 26 h5 v7 h-5 z" fill="#1c2340" />
      <text x="101" y="58" textAnchor="middle" fontSize="9" fontWeight="900" fill="#fff3c9" fontFamily="inherit" letterSpacing="0.5">KPL</text>
      {/* Roof beacon. */}
      <rect x="134" y="11" width="14" height="4" rx="1" fill="#2a3358" />
      <path d="M136 11 Q141 5 146 11 Z" fill="#ffb300" style={{ animation: BEACON }} />
      {/* Headlight, grille and chrome bumpers. */}
      <path d="M190 43 h7 v7 h-7 z" fill="#fff3c9" />
      <path d="M186 52 h12 v6 h-12 z" fill="#2a3358" />
      <path d="M187 54 h10 M187 56 h10" stroke="#5b6585" strokeWidth="0.8" />
      <rect x="184" y="60" width="16" height="5" rx="2" fill="url(#kpl-t-chrome)" />
      <rect x="0" y="60" width="9" height="5" rx="2" fill="url(#kpl-t-chrome)" />
      {/* Chassis and wheel arches. */}
      <rect x="4" y="62" width="192" height="6" rx="2" fill="#1a2140" />
      <path d="M22 64 A20 20 0 0 1 62 64 Z M140 64 A20 20 0 0 1 180 64 Z" fill="#0b0d14" />
      <Wheel cx={42} />
      <Wheel cx={160} />
    </svg>
  );
}

/** A wheel with a five-spoke rim that turns while the truck moves. */
function Wheel({ cx }: { cx: number }) {
  return (
    <g>
      <circle cx={cx} cy={72} r={16} fill="#0b0d14" />
      <circle cx={cx} cy={72} r={14.5} fill="none" stroke="#232a40" strokeWidth="2" strokeDasharray="2.2 2" />
      <motion.g
        style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
        animate={{ rotate: [0, 0, 720, 720, 1260, 1260] }}
        transition={{ duration: T, times: at(0, 0.2, 1.5, 5.0, 6.5, T), ease: ["linear", "easeOut", "linear", "easeInOut", "linear"] }}
      >
        <circle cx={cx} cy={72} r={9.5} fill="url(#kpl-t-chrome)" />
        {[0, 72, 144, 216, 288].map((r) => (
          <path key={r} d={`M${cx} 72 L${cx - 1.6} 63.8 H${cx + 1.6} Z`} fill="#4a5375" transform={`rotate(${r} ${cx} 72)`} />
        ))}
        <circle cx={cx} cy={72} r={2.8} fill="#2a3358" />
      </motion.g>
    </g>
  );
}

/** The garage front (drawing 320 x 260) with the door opening cut out at x 40-280, y 86-260. */
function GarageFront() {
  return (
    <svg viewBox="0 0 320 260" className="block w-full overflow-visible">
      <defs>
        <pattern id="kpl-g-brick" width="24" height="12" patternUnits="userSpaceOnUse">
          <rect width="24" height="12" fill="#1a2a63" />
          <path d="M0 0.5 H24 M0 6.5 H24 M12 0.5 V6.5 M0 6.5 V12 M24 6.5 V12" stroke="#101c46" strokeWidth="1.2" />
        </pattern>
        <filter id="kpl-g-glow" x="-30%" y="-80%" width="160%" height="260%">
          <feGaussianBlur stdDeviation="3.2" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {/* Roof */}
      <path d="M-8 48 L160 2 L328 48 Z" fill="#0a1330" />
      <path d="M-8 48 L160 2 L328 48" fill="none" stroke="#3a4c8a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M40 40 L160 8 L280 40" fill="none" stroke="#14214f" strokeWidth="2" />
      {/* Brick walls around the door. */}
      <path fillRule="evenodd" d="M0 44 H320 V260 H0 Z M40 86 H280 V260 H40 Z" fill="url(#kpl-g-brick)" />
      <path d="M0 44 H320" stroke="#3a4c8a" strokeWidth="3" />
      {/* Small lit windows in the side walls. */}
      {[8, 290].map((x) => (
        <g key={x}>
          <rect x={x} y="112" width="22" height="26" rx="2" fill="#f3d27a" opacity="0.55" />
          <path d={`M${x + 11} 112 V138 M${x} 125 H${x + 22}`} stroke="#101c46" strokeWidth="2" />
        </g>
      ))}
      {/* Hazard stripes at the foot of the door frame. */}
      {[28, 280].map((x) => (
        <rect key={x} x={x} y="226" width="12" height="34" fill="#ffb300" />
      ))}
      <path d="M28 232 l12 -6 M28 244 l12 -6 M28 256 l12 -6 M280 232 l12 -6 M280 244 l12 -6 M280 256 l12 -6" stroke="#04060c" strokeWidth="3.4" />
      {/* Door frame */}
      <path d="M40 260 V86 H280 V260" fill="none" stroke="#d4a537" strokeWidth="5" />
      {/* Neon sign: flickers on as the scene starts. */}
      <rect x="96" y="52" width="128" height="28" rx="6" fill="#070b1d" stroke="#2b3a6e" strokeWidth="2" />
      <g filter="url(#kpl-g-glow)" style={{ animation: "kpl-g-neon 1.3s linear 0.35s forwards", opacity: 0.12 }}>
        <rect x="101" y="56" width="118" height="20" rx="4" fill="none" stroke="#ff6a13" strokeWidth="1.6" />
        <text x="160" y="72" textAnchor="middle" fontSize="17" fontWeight="900" letterSpacing="4" fill="#ffd9a8" stroke="#ff6a13" strokeWidth="0.8" fontFamily="inherit">GARAGE</text>
      </g>
      {/* Wall lamps with light falling on the bricks. */}
      {[70, 250].map((x) => (
        <g key={x}>
          <path d={`M${x - 16} 96 L${x + 16} 96 L${x + 34} 170 L${x - 34} 170 Z`} fill="#ffd27a" opacity="0.09" />
          <path d={`M${x} 60 v20 h-6`} stroke="#2b3a6e" strokeWidth="3" fill="none" />
          <path d={`M${x - 14} 80 h12 l-3 6 h-6 z`} fill="#2b3a6e" />
          <circle cx={x - 8} cy={88} r="3.4" fill="#ffe2a8" filter="url(#kpl-g-glow)" />
        </g>
      ))}
    </svg>
  );
}

/** The road the truck drives on, with lane markings. */
function Road() {
  return (
    <div className="absolute inset-x-0 bottom-0 bg-[#111831]" style={{ height: `${GROUND}%` }}>
      <div className="absolute inset-x-0 top-0 h-[10%] bg-[#2b3a6e]" />
      <div className="absolute inset-x-0 top-1/2 h-[8%] -translate-y-1/2" style={{ background: "repeating-linear-gradient(to right, #d4a537 0 3%, transparent 3% 7%)", opacity: 0.6 }} />
    </div>
  );
}

/** Roller-shutter slats, with the bottom bar and its handle. */
function Shutter() {
  return (
    <div className="absolute inset-0" style={{ background: "repeating-linear-gradient(to bottom, #a7b1cb 0, #c3cbe0 2.5%, #8f9bb8 5.5%, #5b6585 6.5%, #a7b1cb 7%)" }}>
      <div className="absolute inset-0 bg-gradient-to-r from-black/25 via-transparent to-black/25" />
      <div className="absolute inset-x-0 bottom-0 h-[5%] bg-gradient-to-b from-[#c3cbe0] to-[#4a5375]" />
      <div className="absolute inset-x-[40%] bottom-[7%] h-[3.5%] rounded-full bg-[#2a3358] shadow-[inset_0_0.2vh_0_rgba(255,255,255,0.25)]" />
    </div>
  );
}
