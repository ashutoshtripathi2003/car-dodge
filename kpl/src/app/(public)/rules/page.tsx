import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/public/section";
import { RichText } from "@/components/ui/misc";
import { getPage } from "@/lib/public-data";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPage("rules"))?.title ?? "Rules & regulations" };
}

interface Section { heading: string; body: string }

/**
 * Splits the committee's text (edited in Admin, Rules) at each "## " heading,
 * so every rule group gets its own block. Text before the first heading is an
 * introduction.
 */
function splitSections(text: string): { intro: string; sections: Section[] } {
  const lines = text.replace(/\r/g, "").split("\n");
  const intro: string[] = [];
  const sections: Section[] = [];
  for (const line of lines) {
    if (line.startsWith("## ")) sections.push({ heading: line.slice(3).trim(), body: "" });
    else if (sections.length) sections[sections.length - 1].body += line + "\n";
    else intro.push(line);
  }
  return { intro: intro.join("\n").trim(), sections: sections.map((s) => ({ ...s, body: s.body.trim() })) };
}

export default async function RulesPage() {
  const page = await getPage("rules");
  if (!page) notFound();
  const { intro, sections } = splitSections(page.body);

  return (
    <>
      <PageHero title={page.title} intro={page.subtitle} />
      <div className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 sm:py-20">
        {intro && <RichText text={intro} className="mb-12 text-lg" />}
        <div className="divide-y divide-line border-y border-line">
          {sections.map((s) => (
            <section key={s.heading} className="grid gap-4 py-10 sm:grid-cols-[13rem_1fr] sm:gap-10">
              <h2 className="font-display text-2xl font-bold leading-tight text-gold-light sm:text-3xl">{s.heading}</h2>
              <RichText text={s.body} className="rules-list text-lg" />
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
