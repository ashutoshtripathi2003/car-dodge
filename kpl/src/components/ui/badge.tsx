import type { ReactNode } from "react";
import { cn } from "./cn";

const tones = {
  neutral: "bg-white/8 text-mist ring-white/10",
  gold: "bg-gold/12 text-gold-light ring-gold/30",
  ember: "bg-ember/15 text-ember ring-ember/35",
  success: "bg-success/12 text-success ring-success/30",
  danger: "bg-danger/12 text-danger ring-danger/30",
  info: "bg-info/12 text-info ring-info/30",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", tones[tone], className)}>
      {children}
    </span>
  );
}

/** Payment status colours: waiting, received, paid offline, issue. */
export const PAYMENT_TONE: Record<string, Tone> = { pending: "ember", verified: "success", offline: "success", rejected: "danger" };

export const STATUS_TONE: Record<string, Tone> = {
  submitted: "info",
  under_review: "gold",
  approved: "success",
  rejected: "danger",
  incomplete: "ember",
  queued: "neutral",
  live: "ember",
  sold: "success",
  unsold: "danger",
  withdrawn: "neutral",
  scheduled: "info",
  paused: "gold",
  completed: "success",
  abandoned: "danger",
  postponed: "gold",
};

export function LiveDot({ className }: { className?: string }) {
  return <span className={cn("inline-block size-2 rounded-full bg-ember animate-pulse-live", className)} aria-hidden />;
}
