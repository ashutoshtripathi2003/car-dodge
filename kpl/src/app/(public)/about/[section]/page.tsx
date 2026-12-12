import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPage } from "@/lib/public-data";
import { AboutPage } from "../about-page";

export const revalidate = 60;

const SECTIONS: Record<string, string> = {
  format: "format",
  rules: "rules",
  eligibility: "eligibility",
  "important-dates": "important_dates",
};

export function generateStaticParams() {
  return Object.keys(SECTIONS).map((section) => ({ section }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const page = SECTIONS[section] ? await getPage(SECTIONS[section]) : null;
  return { title: page?.title ?? "About KPL" };
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const key = SECTIONS[section];
  if (!key) notFound();
  return <AboutPage pageKey={key} current={`/about/${section}`} />;
}
