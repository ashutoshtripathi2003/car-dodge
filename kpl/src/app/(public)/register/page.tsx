import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Gavel } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { buttonClass } from "@/components/ui/button";
import { getSiteSettings, registrationIsOpen } from "@/lib/public-data";
import { formatDate, formatDateTime } from "@/lib/format";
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
  // KPL 2026 was Season 4, so the season number follows from the year.
  const seasonNumber = Number(s.season) - 2022;
  return (
    <>
      <PageHero
        eyebrow={open ? "Player registration" : undefined}
        title={
          open ? (
            <>
              {s.short_name} {s.season}
              <span className="hidden sm:inline"> | </span>
              <br className="sm:hidden" />
              Season {seasonNumber}
            </>
          ) : (
            "Player registration"
          )
        }
        intro={
          open
            ? `We are excited to announce that ${s.short_name} ${s.season} – Season ${seasonNumber} is back once again! With the same passion, energy, and love for cricket, player registrations are now open. Join us, be a part of the action, and help us make ${s.short_name} Season ${seasonNumber} a successful and memorable tournament. 🥳🏏🏆`
            : "Registrations are closed for this season."
        }
      >
        {open && (
          <ul className="mt-7 flex flex-wrap gap-3 text-sm">
            {[
              { label: "Player auction", at: s.auction_date, icon: Gavel },
              { label: "League starts", at: s.tournament_starts_at, icon: CalendarDays },
            ].map(({ label, at, icon: Icon }) =>
              at ? (
                <li key={label} className="flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-paper">
                  <Icon className="size-4 text-gold" aria-hidden />
                  <span className="text-mist">{label}:</span> {formatDate(at, { weekday: "long", month: "long" })}
                </li>
              ) : null,
            )}
          </ul>
        )}
        {s.registration_deadline && open && <p className="mt-5 text-sm text-mist">Registrations close {formatDateTime(s.registration_deadline)}</p>}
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
