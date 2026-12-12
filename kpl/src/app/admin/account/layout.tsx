import type { Metadata } from "next";
import Link from "next/link";
import { KplCrest } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Account security", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#060913]">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/admin" className="flex items-center gap-3">
            <KplCrest className="size-8" />
            <span className="font-display text-xl font-bold">KPL Control Centre</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">{children}</main>
    </div>
  );
}
