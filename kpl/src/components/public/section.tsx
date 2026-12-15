import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export function Section({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-24", className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ title, intro, action }: { title: string; intro?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-5xl font-extrabold leading-[0.95] sm:text-6xl">{title}</h2>
        {intro && <p className="mt-3 max-w-xl text-mist">{intro}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHero({ title, intro, eyebrow, children }: { title: ReactNode; intro?: ReactNode; eyebrow?: string; children?: ReactNode }) {
  return (
    <div className="relative overflow-hidden border-b border-line bg-[radial-gradient(90%_120%_at_85%_0%,#16255a_0%,#0a1330_45%,#04060c_100%)] pt-18">
      <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-gold/10 blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-4 pb-12 pt-14 sm:px-6 sm:pb-16 sm:pt-20">
        {eyebrow && <p className="mb-4 whitespace-pre font-display text-xl font-bold text-gold-light sm:text-2xl">{eyebrow}</p>}
        <h1 className="font-display text-6xl font-black leading-[0.9] sm:text-7xl lg:text-8xl">{title}</h1>
        {intro && <p className="mt-4 max-w-2xl text-lg text-mist">{intro}</p>}
        {children}
      </div>
    </div>
  );
}
