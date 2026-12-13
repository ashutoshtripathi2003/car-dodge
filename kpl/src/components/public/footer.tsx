import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import type { SiteSettings } from "@/lib/types";
import { NAV_LINKS } from "./nav-links";
import { SOCIAL_LABELS, SocialIcon } from "./social-icons";

export function Footer({ settings, logoUrl }: { settings: SiteSettings; logoUrl: string | null }) {
  const socials = Object.entries(settings.social_links ?? {}).filter(([k, v]) => v && SOCIAL_LABELS[k]);
  return (
    <footer className="relative mt-auto border-t border-line bg-ink">
      <div className="h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" />
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-12 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo logoUrl={logoUrl} />
          {socials.length > 0 && (
            <ul className="mt-5 flex gap-2">
              {socials.map(([k, v]) => (
                <li key={k}>
                  <a href={v} target="_blank" rel="noopener noreferrer" aria-label={SOCIAL_LABELS[k]}
                    className="flex size-10 items-center justify-center rounded-full border border-line text-mist transition hover:border-gold hover:text-gold-light">
                    <SocialIcon name={k} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-7 gap-y-3 text-sm">
            <li><Link href="/register" className="font-semibold text-gold-light hover:text-paper">Register</Link></li>
            {NAV_LINKS.map((l) => (
              <li key={l.href}><Link href={l.href} className="text-steel hover:text-paper">{l.label}</Link></li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-line/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-steel sm:px-6">
          <p>© {settings.season} {settings.tournament_name}</p>
          <Link href="/admin/login" className="hover:text-paper" rel="nofollow">Administrator sign-in</Link>
        </div>
      </div>
    </footer>
  );
}
