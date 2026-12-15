import { RichText } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";

interface Section { heading: string; body: string }

/**
 * Splits committee-edited text at each "## " heading so every group gets its
 * own block. Text before the first heading is shown as an introduction.
 */
function splitSections(text: string): { intro: string; sections: Section[] } {
  const intro: string[] = [];
  const sections: Section[] = [];
  for (const line of text.replace(/\r/g, "").split("\n")) {
    if (line.startsWith("## ")) sections.push({ heading: line.slice(3).trim(), body: "" });
    else if (sections.length) sections[sections.length - 1].body += line + "\n";
    else intro.push(line);
  }
  return { intro: intro.join("\n").trim(), sections: sections.map((s) => ({ ...s, body: s.body.trim() })) };
}

/** "side" puts each heading beside its list on wide screens; "stacked" keeps it above. */
export function SectionedText({ text, layout = "side" }: { text: string; layout?: "side" | "stacked" }) {
  const { intro, sections } = splitSections(text);
  return (
    <div>
      {intro && <RichText text={intro} className="mb-10 text-lg" />}
      {sections.length > 0 && (
        <div className="divide-y divide-line border-y border-line">
          {sections.map((s, i) => (
            <section
              key={`${i}-${s.heading}`}
              className={cn("grid gap-4 py-10", layout === "side" && "sm:grid-cols-[13rem_1fr] sm:gap-10")}
            >
              <h2 className="font-display text-2xl font-bold leading-tight text-gold-light sm:text-3xl">{s.heading}</h2>
              {s.body && <RichText text={s.body} className="rules-list text-lg" />}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
