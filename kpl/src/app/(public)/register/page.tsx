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
  const payable = Boolean(s.upi_id);
  return (
    <>
      <PageHero
        title="Player registration"
        intro={
          open
            ? `Register for the ${s.short_name} ${s.season} player auction. It takes about five minutes: keep a recent photo and a UPI app ready to pay the ₹${s.registration_fee.toLocaleString("en-IN")} fee.`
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
        {open && payable ? (
          <RegistrationForm
            setup={{
              tournament: `${s.short_name} ${s.season}`,
              prefix: s.registration_prefix,
              fee: s.registration_fee,
              upiId: s.upi_id!,
              payeeName: s.upi_payee_name || `${s.short_name} ${s.season}`,
            }}
          />
        ) : open ? (
          <div className="max-w-xl">
            <h2 className="font-display text-4xl font-extrabold">Registrations open soon</h2>
            <p className="mt-3 text-mist">
              The committee is setting up online payment for the registration fee. Check back shortly, or read the latest news for the opening date.
            </p>
            <div className="mt-6">
              <Link href="/news" className={buttonClass("outline", "lg")}>Read the latest news</Link>
            </div>
          </div>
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
