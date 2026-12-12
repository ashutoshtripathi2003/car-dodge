import { initials } from "@/lib/format";
import { cn } from "@/components/ui/cn";

export function PlayerAvatar({ name, url, className }: { name: string; url?: string | null; className?: string }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} className={cn("size-14 rounded-full object-cover", className)} loading="lazy" />;
  }
  return (
    <span className={cn("flex size-14 items-center justify-center rounded-full bg-night-3 font-display text-lg font-bold text-gold-light", className)} aria-hidden>
      {initials(name)}
    </span>
  );
}
