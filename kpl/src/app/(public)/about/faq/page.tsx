import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/public/section";
import { getFaqs } from "@/lib/public-data";
import { buttonClass } from "@/components/ui/button";

export const revalidate = 60;
export const metadata: Metadata = { title: "Frequently asked questions" };

export default async function FaqPage() {
  const faqs = await getFaqs();
  return (
    <>
      <PageHero title="Frequently asked questions" intro="Answers about registration, verification, the auction and the season." />
      <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6">
        {faqs.length === 0 ? (
          <p className="text-steel">Questions and answers will be published soon.</p>
        ) : (
          <div className="divide-y divide-line border-y border-line">
            {faqs.map((f) => (
              <details key={f.id} className="group py-5">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-lg font-semibold marker:hidden">
                  {f.question}
                  <span className="mt-1 text-gold transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 whitespace-pre-line leading-relaxed text-mist">{f.answer}</p>
              </details>
            ))}
          </div>
        )}
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <p className="text-mist">Still have a question?</p>
          <Link href="/contact" className={buttonClass("outline")}>
            Contact the committee
          </Link>
        </div>
      </div>
    </>
  );
}
