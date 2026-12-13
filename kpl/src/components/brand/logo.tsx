import { useId } from "react";
import { cn } from "@/components/ui/cn";

/** One cricket bat, drawn pointing up with its handle at the top. */
function Bat({ fill, rotate }: { fill: string; rotate: number }) {
  return (
    <g transform={`rotate(${rotate} 80 60)`}>
      <rect x="77.6" y="16" width="4.8" height="17" rx="2.2" fill="#0B1534" stroke={fill} strokeWidth="1.4" />
      <path d="M75.5 33h9l1.6 3.5V86a5 5 0 0 1-5 5h-2.2a5 5 0 0 1-5-5V36.5Z" fill={fill} stroke="#5E4209" strokeWidth="1" />
      <path d="M80 37v50" stroke="#FFF1C2" strokeOpacity="0.55" strokeWidth="1" />
    </g>
  );
}

/**
 * KPL crest: a gold shield with crossed bats and a ball under floodlights,
 * the KPL wordmark and a 2027 ribbon. An uploaded logo (Admin → Settings →
 * Logo) replaces it everywhere the logo appears.
 */
export function KplCrest({ className, title = "KPL 2027" }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  const gold = `url(#g${id})`;
  return (
    <svg viewBox="0 0 160 184" className={cn("h-12 w-auto", className)} role="img" aria-label={title}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#FFF4CF" />
          <stop offset="0.3" stopColor="#F3D27A" />
          <stop offset="0.65" stopColor="#D4A537" />
          <stop offset="1" stopColor="#8E6514" />
        </linearGradient>
        <linearGradient id={`d${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B8892A" />
          <stop offset="1" stopColor="#6E4D0E" />
        </linearGradient>
        <linearGradient id={`n${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1B2D6B" />
          <stop offset="0.55" stopColor="#0C1638" />
          <stop offset="1" stopColor="#050916" />
        </linearGradient>
        <radialGradient id={`b${id}`} cx="0.36" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#FFB27A" />
          <stop offset="0.45" stopColor="#FF6A13" />
          <stop offset="1" stopColor="#B3360A" />
        </radialGradient>
        <radialGradient id={`l${id}`} cx="0.5" cy="0" r="0.9">
          <stop offset="0" stopColor="#FFF4CF" stopOpacity="0.32" />
          <stop offset="1" stopColor="#FFF4CF" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`c${id}`}>
          <path d="M80 14 141 30v62c0 37-24 61-61 76-37-15-61-39-61-76V30Z" />
        </clipPath>
      </defs>
      {/* Shield: gold rim, navy field */}
      <path d="M80 3 151 22v70c0 44-29 72-71 89C38 164 9 136 9 92V22Z" fill={gold} />
      <path d="M80 3 151 22v70c0 44-29 72-71 89C38 164 9 136 9 92V22Z" fill="none" stroke="#5E4209" strokeOpacity="0.6" strokeWidth="1.2" />
      <path d="M80 14 141 30v62c0 37-24 61-61 76-37-15-61-39-61-76V30Z" fill={`url(#n${id})`} />
      {/* Floodlight beams */}
      <g clipPath={`url(#c${id})`}>
        <path d="M80 10 20 120h30Zm0 0 60 110h-30Z" fill={`url(#l${id})`} />
        <path d="M80 10 62 120h36Z" fill={`url(#l${id})`} />
      </g>
      {/* Crossed bats with the ball where they cross */}
      <Bat fill={gold} rotate={-36} />
      <Bat fill={gold} rotate={36} />
      <circle cx="80" cy="58" r="13.5" fill={`url(#b${id})`} stroke="#5A1A04" strokeWidth="1" />
      <path d="M71.2 47.8a17 17 0 0 1 0 20.4M88.8 47.8a17 17 0 0 0 0 20.4" fill="none" stroke="#FFE3CF" strokeWidth="1.1" strokeDasharray="1.6 2.2" strokeLinecap="round" />
      <ellipse cx="75.5" cy="52.5" rx="3.6" ry="2.4" fill="#FFF" fillOpacity="0.35" transform="rotate(-30 75.5 52.5)" />
      {/* Wordmark */}
      <text x="80" y="117" textAnchor="middle" fontFamily="var(--font-big-shoulders), 'Arial Narrow', sans-serif" fontWeight="900" fontSize="44" letterSpacing="1.5" fill={gold} stroke="#050916" strokeWidth="3" paintOrder="stroke">
        KPL
      </text>
      {/* 2027 ribbon */}
      <path d="M16 131H2l7 8.5-7 8.5h18Z" fill={`url(#d${id})`} />
      <path d="M144 131h14l-7 8.5 7 8.5h-18Z" fill={`url(#d${id})`} />
      <path d="M14 125h132l-4 19H18Z" fill={gold} stroke="#5E4209" strokeOpacity="0.7" strokeWidth="1" />
      <text x="80" y="139.5" textAnchor="middle" fontFamily="var(--font-barlow), sans-serif" fontWeight="800" fontSize="13" letterSpacing="5" fill="#0B1534">
        2027
      </text>
      <path d="m80 151 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8Z" fill={gold} />
    </svg>
  );
}

/** The uploaded league logo, or the built-in crest when none is uploaded. */
export function BrandMark({ logoUrl, className }: { logoUrl?: string | null; className?: string }) {
  if (!logoUrl) return <KplCrest className={className} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={logoUrl} alt="KPL 2027" className={cn("w-auto object-contain", className)} />;
}

export function Logo({ logoUrl, className, compact }: { logoUrl?: string | null; className?: string; compact?: boolean }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <BrandMark logoUrl={logoUrl} className="h-11" />
      {!compact && (
        <span className="hidden flex-col leading-none sm:flex">
          <span className="font-display text-xl font-extrabold tracking-wide text-paper">KPL 2027</span>
          <span className="text-[0.7rem] font-medium text-steel">Krishnadham Premier League</span>
        </span>
      )}
    </span>
  );
}
