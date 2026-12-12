import { useId } from "react";
import { cn } from "@/components/ui/cn";

/**
 * KPL crest: a pointed shield with a seam-stitched ball arc. Replace it with
 * the official artwork from Admin → Site settings → Logo (uploaded files take
 * precedence everywhere the logo appears).
 */
export function KplCrest({ className, title = "KPL 2027" }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 120 140" className={cn("h-12 w-auto", className)} role="img" aria-label={title}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#FFF1C2" />
          <stop offset="0.35" stopColor="#F3D27A" />
          <stop offset="0.7" stopColor="#D4A537" />
          <stop offset="1" stopColor="#8E6514" />
        </linearGradient>
        <linearGradient id={`n${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#16255A" />
          <stop offset="1" stopColor="#060A1C" />
        </linearGradient>
      </defs>
      <path d="M60 3 113 18v52c0 33-22 56-53 67C29 126 7 103 7 70V18Z" fill={`url(#g${id})`} />
      <path d="M60 11 105 24v46c0 28-18 48-45 58-27-10-45-30-45-58V24Z" fill={`url(#n${id})`} />
      <path d="M22 92c18-26 52-44 78-46" fill="none" stroke="#FF6A13" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M22 92c18-26 52-44 78-46" fill="none" stroke="#FFD6BC" strokeWidth="1.2" strokeDasharray="1.5 5" strokeLinecap="round" transform="translate(0 -5)" />
      <path d="M22 92c18-26 52-44 78-46" fill="none" stroke="#FFD6BC" strokeWidth="1.2" strokeDasharray="1.5 5" strokeLinecap="round" transform="translate(0 5)" />
      <text x="60" y="76" textAnchor="middle" fontFamily="var(--font-big-shoulders), 'Arial Narrow', sans-serif" fontWeight="900" fontSize="40" fill={`url(#g${id})`} letterSpacing="1">
        KPL
      </text>
      <text x="60" y="110" textAnchor="middle" fontFamily="var(--font-barlow), sans-serif" fontWeight="700" fontSize="13" fill="#F7F8FB" letterSpacing="4">
        2027
      </text>
    </svg>
  );
}

export function Logo({ logoUrl, className, compact }: { logoUrl?: string | null; className?: string; compact?: boolean }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="KPL 2027" className="h-11 w-auto object-contain" />
      ) : (
        <KplCrest className="h-11" />
      )}
      {!compact && (
        <span className="hidden flex-col leading-none sm:flex">
          <span className="font-display text-xl font-extrabold tracking-wide text-paper">KPL 2027</span>
          <span className="text-[0.7rem] font-medium text-steel">Krishnadham Premier League</span>
        </span>
      )}
    </span>
  );
}
