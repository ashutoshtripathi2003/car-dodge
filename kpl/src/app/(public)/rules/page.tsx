import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/public/section";
import { SectionedText } from "@/components/public/sectioned-text";
import { getPage } from "@/lib/public-data";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPage("rules"))?.title ?? "Rules & regulations" };
}

export default async function RulesPage() {
  const page = await getPage("rules");
  if (!page) notFound();
  return (
    <>
      <PageHero title={page.title} intro={page.subtitle} />
      <div className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 sm:py-20">
        <SectionedText text={page.body} />
      </div>
    </>
  );
}
