import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export function Stat({ label, value, note, href, accent }: { label: string; value: ReactNode; note?: ReactNode; href?: string; accent?: boolean }) {
  const inner = (
    <>
      <p className="text-sm text-steel">{label}</p>
      <p className={cn("mt-1 font-display text-4xl font-bold leading-none tabular", accent ? "text-gold-light" : "text-paper")}>{value}</p>
      {note && <p className="mt-2 text-xs text-steel">{note}</p>}
    </>
  );
  const cls = "block rounded-xl border border-line bg-night/70 px-5 py-4";
  return href ? <Link href={href} className={cn(cls, "transition hover:border-gold/50")}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
