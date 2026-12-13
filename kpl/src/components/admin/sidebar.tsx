"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays, ChartColumn, FileText, Gauge, Gavel, Image as ImageIcon, Inbox, KeyRound, LogOut, Megaphone, Menu,
  ScrollText, Settings, Shield, Star, Upload, UserPlus, Users, X, ShieldCheck, ExternalLink,
} from "lucide-react";
import { BrandMark } from "@/components/brand/logo";
import { cn } from "@/components/ui/cn";
import { signOut } from "@/app/admin/actions";
import type { NavGroup } from "./nav";

const ICONS = {
  gauge: Gauge, users: Users, "user-plus": UserPlus, upload: Upload, gavel: Gavel, chart: ChartColumn, shield: Shield,
  calendar: CalendarDays, megaphone: Megaphone, file: FileText, image: ImageIcon, star: Star, inbox: Inbox,
  settings: Settings, key: KeyRound, scroll: ScrollText,
} as const;

export function AdminSidebar({ nav, name, roleLabel, logoUrl }: { nav: NavGroup[]; name: string; roleLabel: string; logoUrl: string | null }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const all = nav.flatMap((g) => g.items.map((i) => i.href));
  // Longest matching prefix wins so /admin/players/new doesn't also light up /admin/players.
  const active = all.filter((h) => path === h || (h !== "/admin" && path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];

  const body = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <BrandMark logoUrl={logoUrl} className="h-11 max-w-14 shrink-0" />
        <div className="leading-tight">
          <p className="font-display text-xl font-bold">KPL Control Centre</p>
          <p className="text-xs text-steel">Season 2027</p>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Control Centre">
        {nav.map((g) => (
          <div key={g.title} className="mt-4">
            <p className="px-3 pb-1.5 text-xs font-medium text-steel/80">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const Icon = ICONS[i.icon as keyof typeof ICONS] ?? Gauge;
                const on = active === i.href;
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      onClick={() => setOpen(false)}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                        on ? "bg-gold/12 font-semibold text-gold-light" : "text-mist hover:bg-white/5 hover:text-paper",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {i.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <Link href="/admin/account/security" className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5">
          <span className="grid size-8 place-items-center rounded-full bg-night-3 text-xs font-bold">{name.slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-medium">{name}</span>
            <span className="block text-xs text-steel">{roleLabel}</span>
          </span>
          <ShieldCheck className="ml-auto size-4 text-steel" aria-label="Account security" />
        </Link>
        <div className="mt-1 flex gap-1">
          <Link href="/" target="_blank" className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-xs text-steel hover:bg-white/5 hover:text-paper">
            <ExternalLink className="size-3.5" aria-hidden /> View website
          </Link>
          <button onClick={() => signOut()} className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-xs text-steel hover:bg-white/5 hover:text-paper">
            <LogOut className="size-3.5" aria-hidden /> Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <BrandMark logoUrl={logoUrl} className="h-8 max-w-12 shrink-0" />
          <span className="font-display text-lg font-bold">KPL Control Centre</span>
        </div>
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-white/5" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
      </div>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-line bg-ink lg:block">{body}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} aria-label="Close menu" />
          <div className="absolute inset-y-0 left-0 w-72 border-r border-line bg-ink">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-5 rounded-lg p-1.5 hover:bg-white/5" aria-label="Close menu">
              <X className="size-5" />
            </button>
            {body}
          </div>
        </div>
      )}
    </>
  );
}
