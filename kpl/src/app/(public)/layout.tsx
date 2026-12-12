import { Navbar } from "@/components/public/navbar";
import { Footer } from "@/components/public/footer";
import { getSiteSettings, registrationIsOpen } from "@/lib/public-data";
import { publicStorageUrl } from "@/lib/env";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();
  const logoUrl = publicStorageUrl(settings.logo_path);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-gold focus:px-4 focus:py-2 focus:text-ink">
        Skip to content
      </a>
      <Navbar logoUrl={logoUrl} registrationOpen={registrationIsOpen(settings)} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <Footer settings={settings} logoUrl={logoUrl} />
    </>
  );
}
