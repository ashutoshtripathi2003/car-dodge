"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { ABOUT_LINKS, NAV_LINKS } from "./nav-links";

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

        <ul className="hidden items-center gap-1 lg:flex">
          <li className="group relative">
            <Link
              href="/about"
              className={cn("flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium text-mist hover:text-paper", active("/about") && "text-gold-light")}
            >
              About KPL <ChevronDown className="size-3.5 transition group-hover:rotate-180" aria-hidden />
            </Link>
            <div className="invisible absolute left-0 top-full w-60 translate-y-1 pt-2 opacity-0 transition group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
              <ul className="rounded-xl border border-line bg-night/95 p-2 shadow-2xl backdrop-blur">
                {ABOUT_LINKS.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="block rounded-md px-3 py-2 text-sm text-mist hover:bg-white/5 hover:text-paper">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </li>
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
            className="rounded-md p-2 text-paper lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
          >
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </nav>

      <div id="mobile-menu" hidden={!open} className="h-[calc(100dvh-4.5rem)] overflow-y-auto border-t border-line bg-ink px-4 pb-10 pt-4 lg:hidden">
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
        <p className="mt-6 text-sm font-semibold text-steel">About the tournament</p>
        <ul className="mt-2 grid grid-cols-2 gap-x-4">
          {ABOUT_LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="block py-2 text-mist">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-8 grid gap-3">
          <Link href="/register" className={buttonClass("gold", "lg")}>
            Register for KPL 2027
          </Link>
          <Link href="/register/status" className={buttonClass("outline", "lg")}>
            Check registration status
          </Link>
        </div>
      </div>
    </header>
  );
}
