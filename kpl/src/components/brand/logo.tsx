import { cn } from "@/components/ui/cn";

/**
 * The official KPL 2027 logo, built into the site. A logo uploaded in
 * Admin → Settings → Logo replaces it everywhere the logo appears.
 */
export function KplCrest({ className, title = "KPL 2027, Krishnadham Premier League" }: { className?: string; title?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/kpl-logo.webp" width={417} height={600} alt={title} className={cn("h-12 w-auto object-contain", className)} />;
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
      <BrandMark logoUrl={logoUrl} className="h-14" />
      {!compact && (
        <span className="hidden flex-col leading-none sm:flex">
          <span className="font-display text-xl font-extrabold tracking-wide text-paper">KPL 2027</span>
          <span className="text-[0.7rem] font-medium text-steel">Krishnadham Premier League</span>
        </span>
      )}
    </span>
  );
}
