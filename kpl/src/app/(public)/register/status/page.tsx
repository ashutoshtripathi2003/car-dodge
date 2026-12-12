import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { getSiteSettings } from "@/lib/public-data";
import { StatusForm } from "./status-form";

export const metadata: Metadata = { title: "Registration status", robots: { index: false } };

export default async function StatusPage() {
  const s = await getSiteSettings();
  return (
    <>
      <PageHero title="Registration status" intro="Enter the details you registered with to see where your application stands." />
      <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <StatusForm tournament={`${s.short_name} ${s.season}`} />
      </div>
    </>
  );
}
