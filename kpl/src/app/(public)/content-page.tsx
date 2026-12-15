import { notFound } from "next/navigation";
import { PageHero } from "@/components/public/section";
import { RichText } from "@/components/ui/misc";
import { getPage } from "@/lib/public-data";

/** A page whose text the committee edits in Admin, Website pages. */
export async function ContentPage({ pageKey }: { pageKey: string }) {
  const page = await getPage(pageKey);
  if (!page) notFound();
  return (
    <>
      <PageHero title={page.title} intro={page.subtitle} />
      <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        <RichText text={page.body} className="text-lg" />
      </div>
    </>
  );
}
