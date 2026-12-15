import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/public/section";
import { buttonClass } from "@/components/ui/button";
import { getSiteSettings, registrationIsOpen } from "@/lib/public-data";
import { formatDateTime } from "@/lib/format";
import { publicStorageUrl } from "@/lib/env";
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
        title={open ? "Your season starts here" : "Player registration"}
        intro={
          open
            ? `Register for the ${s.short_name} ${s.season} player auction. One form, one payment, and you are in the pool. The team owners are waiting to bid.`
            : "Registrations are closed for this season."
        }
      >
        {s.registration_deadline && open && <p className="mt-6 text-sm text-mist">Closes {formatDateTime(s.registration_deadline)}</p>}
      </PageHero>
      <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        {open ? (
          <RegistrationForm
            setup={{
              tournament: `${s.short_name} ${s.season}`,
              prefix: s.registration_prefix,
              fee: s.registration_fee,
              upiId: s.upi_id,
              payeeName: s.upi_payee_name || `${s.short_name} ${s.season}`,
              qrUrl: publicStorageUrl(s.payment_qr_path),
            }}
          />
        ) : (
          <div className="max-w-xl">
            <h2 className="font-display text-4xl font-extrabold">Registrations are closed</h2>
            <p className="mt-3 text-mist">
              The window for new player registrations has ended. See you at the auction.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/important-dates" className={buttonClass("gold", "lg")}>Important dates</Link>
              <Link href="/teams" className={buttonClass("outline", "lg")}>Meet the teams</Link>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
