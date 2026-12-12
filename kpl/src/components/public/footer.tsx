import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import type { SiteSettings } from "@/lib/types";
import { ABOUT_LINKS, NAV_LINKS } from "./nav-links";
import { SOCIAL_LABELS, SocialIcon } from "./social-icons";

export function Footer({ settings, logoUrl }: { settings: SiteSettings; logoUrl: string | null }) {
  const socials = Object.entries(settings.social_links ?? {}).filter(([k, v]) => v && SOCIAL_LABELS[k]);
  return (
    <footer className="relative mt-auto border-t border-line bg-ink">
      <div className="h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Logo logoUrl={logoUrl} />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-steel">
            The official digital home of the {settings.tournament_name} {settings.season}. Registration, auction, fixtures and results — all in one place.
          </p>
          {socials.length > 0 && (
            <ul className="mt-5 flex gap-2">
              {socials.map(([k, v]) => (
                <li key={k}>
                  <a
                    href={v}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex size-10 items-center justify-center rounded-full border border-line text-mist transition hover:border-gold hover:text-gold-light"
                    aria-label={SOCIAL_LABELS[k]}
                  >
                    <SocialIcon name={k} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2 className="font-display text-lg font-bold">Tournament</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {ABOUT_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-steel hover:text-paper">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-display text-lg font-bold">Explore</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/register" className="text-steel hover:text-paper">
                Player registration
              </Link>
            </li>
            <li>
              <Link href="/register/status" className="text-steel hover:text-paper">
                Registration status
              </Link>
            </li>
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-steel hover:text-paper">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-display text-lg font-bold">Organising committee</h2>
          <ul className="mt-3 space-y-3 text-sm text-steel">
            <li className="flex gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              <span>{settings.contact_address || `${settings.venue}, ${settings.city}`}</span>
            </li>
            {settings.contact_phone && (
              <li className="flex gap-2.5">
                <Phone className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
                <a href={`tel:${settings.contact_phone.replace(/\s/g, "")}`} className="hover:text-paper">
                  {settings.contact_phone}
                </a>
              </li>
            )}
            {settings.contact_email && (
              <li className="flex gap-2.5">
                <Mail className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
                <a href={`mailto:${settings.contact_email}`} className="hover:text-paper">
                  {settings.contact_email}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-line/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-steel sm:px-6">
          <p>
            © {settings.season} {settings.tournament_name}. All rights reserved.
          </p>
          <Link href="/admin/login" className="hover:text-paper" rel="nofollow">
            Administrator sign-in
          </Link>
        </div>
      </div>
    </footer>
  );
}
