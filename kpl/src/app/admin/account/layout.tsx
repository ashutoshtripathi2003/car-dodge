import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/brand/logo";
import { getLogoUrl } from "@/lib/public-data";

export const metadata: Metadata = { title: "Account security", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const logoUrl = await getLogoUrl();
  return (
    <div className="min-h-dvh bg-[#060913]">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/admin" className="flex items-center gap-3">
            <BrandMark logoUrl={logoUrl} className="h-10 max-w-14" />
            <span className="font-display text-xl font-bold">KPL Control Centre</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">{children}</main>
    </div>
  );
}
