import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/public/section";
import { buttonClass } from "@/components/ui/button";
import { getSiteSettings, registrationIsOpen } from "@/lib/public-data";
import { formatDateTime } from "@/lib/format";
import { RegistrationForm } from "./registration-form";

export const revalidate = 60;
export const metadata: Metadata = {
  title: "Player registration",
  description: "Register to play in the Krishnadham Premier League 2027 player auction.",
};

export default async function RegisterPage() {
  const s = await getSiteSettings();
  const open = registrationIsOpen(s);
  return (
    <>
      <PageHero
        title="Player registration"
        intro={
          open
            ? `Register once to enter the ${s.short_name} ${s.season} player pool. It takes about ten minutes. Keep a recent photo ready.`
            : "Registrations are closed for this season."
        }
      >
        <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-sm text-mist">
          {s.registration_deadline && open && <p>Closes {formatDateTime(s.registration_deadline)}</p>}
          <Link href="/register/status" className="text-gold-light underline-offset-4 hover:underline">
            Already registered? Check your status
          </Link>
        </div>
      </PageHero>
      <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        {open ? (
          <RegistrationForm
            rules={{
              tournament: `${s.short_name} ${s.season}`,
              minAge: s.min_age,
              maxAge: s.max_age,
              requireGender: s.require_gender,
              requireAddress: s.require_address,
              requireIdDocument: s.require_id_document,
            }}
          />
        ) : (
          <div className="max-w-xl">
            <h2 className="font-display text-4xl font-extrabold">Registrations are closed</h2>
            <p className="mt-3 text-mist">
              The window for new player registrations has ended. If you have already registered you can still check your application.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/register/status" className={buttonClass("gold", "lg")}>Check registration status</Link>
              <Link href="/news" className={buttonClass("outline", "lg")}>Read the latest news</Link>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
