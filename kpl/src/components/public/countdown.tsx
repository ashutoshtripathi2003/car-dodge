"use client";
import { useEffect, useState } from "react";

function parts(target: number, now: number) {
  const diff = Math.max(0, target - now);
  return {
    done: diff === 0,
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff / 3_600_000) % 24),
    minutes: Math.floor((diff / 60_000) % 60),
    seconds: Math.floor((diff / 1000) % 60),
  };
}

/** Scoreboard-style countdown to the first ball. */
export function Countdown({ target, doneLabel = "The season is underway" }: { target: string; doneLabel?: string }) {
  const t = new Date(target).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const p = parts(t, now ?? t - 1);
  if (now !== null && p.done) {
    return <p className="font-display text-3xl font-bold text-gold-light">{doneLabel}</p>;
  }
  const cells: [string, number][] = [
    ["Days", p.days],
    ["Hours", p.hours],
    ["Minutes", p.minutes],
    ["Seconds", p.seconds],
  ];
  return (
    <div className="flex items-stretch gap-1.5 sm:gap-2" role="timer" aria-label="Countdown to the opening match">
      {cells.map(([label, value]) => (
        <div key={label} className="flex min-w-[4.25rem] flex-col items-center rounded-lg border border-gold/25 bg-ink/80 px-2 pb-1.5 pt-1 shadow-[inset_0_-14px_24px_-18px_rgba(212,165,55,0.45)] sm:min-w-[5.5rem]">
          <span className="font-display text-4xl font-black leading-none text-metal tabular sm:text-6xl" suppressHydrationWarning>
            {now === null ? "--" : String(value).padStart(2, "0")}
          </span>
          <span className="mt-1 text-[0.7rem] font-medium text-steel">{label}</span>
        </div>
      ))}
    </div>
  );
}
