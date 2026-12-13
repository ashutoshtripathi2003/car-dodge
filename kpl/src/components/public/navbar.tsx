"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { NAV_LINKS } from "./nav-links";

export function Navbar({ logoUrl, registrationOpen }: { logoUrl: string | null; registrationOpen: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the mobile menu when the route changes.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 transition-colors duration-300",
        scrolled || open ? "border-b border-line/80 bg-ink/85 backdrop-blur-md" : "bg-gradient-to-b from-ink/80 to-transparent",
      )}
    >
      <nav className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6" aria-label="Main">
        <Link href="/" aria-label="KPL 2027 home">
          <Logo logoUrl={logoUrl} />
        </Link>

        <ul className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active(l.href) ? "page" : undefined}
                className={cn("rounded-md px-3 py-2 text-sm font-medium text-mist transition hover:text-paper", active(l.href) && "text-gold-light")}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <Link href="/register" className={buttonClass("gold", "md", "hidden sm:inline-flex")}>
            {registrationOpen ? "Register now" : "Registration"}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-md p-2 text-paper md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
          >
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </nav>

      <div id="mobile-menu" hidden={!open} className="h-[calc(100dvh-4.5rem)] overflow-y-auto border-t border-line bg-ink px-4 pb-10 pt-4 md:hidden">
        <ul className="flex flex-col">
          <li>
            <Link href="/" className="block border-b border-line/60 py-3.5 font-display text-3xl font-bold">
              Home
            </Link>
          </li>
          {NAV_LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={cn("block border-b border-line/60 py-3.5 font-display text-3xl font-bold", active(l.href) && "text-gold-light")}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-8 grid gap-3">
          <Link href="/register" className={buttonClass("gold", "lg")}>
            Register for KPL 2027
          </Link>
        </div>
      </div>
    </header>
  );
}
