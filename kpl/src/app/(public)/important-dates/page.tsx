import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/public/section";
import { buttonClass } from "@/components/ui/button";
import { getSiteSettings, registrationIsOpen } from "@/lib/public-data";
import { formatDate, formatDateTime } from "@/lib/format";

export const revalidate = 60;
export const metadata: Metadata = { title: "Important dates" };

/**
 * Built from the dates in Settings, so the page never drifts from the rest of
 * the site. The committee changes a date in Admin, Settings, Website (and the
 * registration deadline in Settings, Registration).
 */
export default async function ImportantDatesPage() {
  const s = await getSiteSettings();
  const open = registrationIsOpen(s);
  const steps = [
    {
      title: open ? "Registrations open" : "Registrations closed",
      when: open ? "Now, on this website" : "The registration window has ended",
      note: s.registration_deadline ? `Last date to register: ${formatDateTime(s.registration_deadline)}` : null,
    },
    {
      title: "Payment check",
      when: "Before the auction",
      note: "The committee checks every payment. Everyone who registers goes into the auction.",
    },
    {
      title: "Player auction",
      when: s.auction_date ? formatDate(s.auction_date, { weekday: "long", month: "long" }) : "Date to be announced",
      note: s.auction_venue ? `At ${s.auction_venue}` : null,
    },
    {
      title: "League starts",
      when: s.tournament_starts_at ? formatDate(s.tournament_starts_at, { weekday: "long", month: "long" }) : "Date to be announced",
      note: null,
    },
  ];

  return (
    <>
      <PageHero title="Important dates" intro={`The road to ${s.short_name} ${s.season}.`} />
      <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        <ol className="relative space-y-10 border-l-2 border-line pl-8">
          {steps.map((step, i) => (
            <li key={step.title} className="relative">
              <span
                className="absolute -left-[3.05rem] top-0 grid size-9 place-items-center rounded-full border-2 border-gold bg-ink font-display text-lg font-bold text-gold"
                aria-hidden
              >
                {i + 1}
              </span>
              <h2 className="font-display text-3xl font-extrabold">{step.title}</h2>
              <p className="mt-1 font-display text-2xl font-bold text-gold-light">{step.when}</p>
              {step.note && <p className="mt-2 text-mist">{step.note}</p>}
            </li>
          ))}
        </ol>
        {open && (
          <Link href="/register" className={buttonClass("gold", "lg", "mt-14")}>
            Register now
          </Link>
        )}
      </div>
    </>
  );
}
