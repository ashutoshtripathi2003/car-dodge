import { publicStorageUrl } from "@/lib/env";
import { cn } from "@/components/ui/cn";

export function TeamCrest({
  name,
  shortName,
  logoPath,
  primary,
  secondary,
  className,
}: {
  name: string;
  shortName?: string | null;
  logoPath?: string | null;
  primary?: string | null;
  secondary?: string | null;
  className?: string;
}) {
  const url = publicStorageUrl(logoPath);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} className={cn("size-14 rounded-full object-cover", className)} style={{ boxShadow: `0 0 0 3px ${primary ?? "#D4A537"}` }} />;
  }
  return (
    <span
      className={cn("flex size-14 items-center justify-center rounded-full font-display text-xl font-black ring-2 ring-inset ring-white/15", className)}
      style={{ background: `linear-gradient(150deg, ${primary ?? "#D4A537"}, ${secondary ?? "#0A1330"})` }}
      aria-label={`${name} crest`}
      role="img"
    >
      <span className="text-white drop-shadow">{shortName ?? name.slice(0, 3).toUpperCase()}</span>
    </span>
  );
}
