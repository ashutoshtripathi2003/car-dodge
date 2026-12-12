import type { Metadata } from "next";
import { Mail, MapPin, Phone } from "lucide-react";
import { PageHero } from "@/components/public/section";
import { getPage, getSiteSettings } from "@/lib/public-data";
import { ContactForm } from "./contact-form";

export const revalidate = 60;
export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage() {
  const [settings, page] = await Promise.all([getSiteSettings(), getPage("contact")]);
  return (
    <>
      <PageHero title="Contact" intro={page?.body ?? "Reach the KPL organising committee."} />
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
        <ul className="space-y-6">
          <li className="flex gap-4">
            <MapPin className="mt-1 size-5 text-gold" aria-hidden />
            <div>
              <p className="font-semibold">Venue</p>
              <p className="text-mist">{settings.contact_address || `${settings.venue}, ${settings.city}`}</p>
            </div>
          </li>
          {settings.contact_phone && (
            <li className="flex gap-4">
              <Phone className="mt-1 size-5 text-gold" aria-hidden />
              <div>
                <p className="font-semibold">Phone</p>
                <a href={`tel:${settings.contact_phone.replace(/\s/g, "")}`} className="text-mist hover:text-paper">{settings.contact_phone}</a>
              </div>
            </li>
          )}
          {settings.contact_email && (
            <li className="flex gap-4">
              <Mail className="mt-1 size-5 text-gold" aria-hidden />
              <div>
                <p className="font-semibold">Email</p>
                <a href={`mailto:${settings.contact_email}`} className="text-mist hover:text-paper">{settings.contact_email}</a>
              </div>
            </li>
          )}
        </ul>
        <div className="rounded-2xl border border-line bg-night/60 p-6 sm:p-8">
          <h2 className="mb-6 font-display text-3xl font-bold">Send a message</h2>
          <ContactForm />
        </div>
      </div>
    </>
  );
}
