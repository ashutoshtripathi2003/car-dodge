import type { Metadata, Viewport } from "next";
import { Barlow, Big_Shoulders } from "next/font/google";
import { Toaster } from "sonner";
import { SITE_URL } from "@/lib/env";
import "./globals.css";

const display = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  adjustFontFallback: false,
});
const body = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "KPL 2027 — Krishnadham Premier League",
    template: "%s · KPL 2027",
  },
  description:
    "The official home of the Krishnadham Premier League 2027: player registration, teams, the live player auction, fixtures, results and news.",
  openGraph: {
    title: "KPL 2027 — The game begins here.",
    description: "Krishnadham Premier League 2027 — where passion meets competition.",
    type: "website",
    siteName: "KPL 2027",
  },
};

export const viewport: Viewport = {
  themeColor: "#04060c",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster
          theme="dark"
          position="top-right"
          toastOptions={{ classNames: { toast: "!bg-night !border-line !text-paper", description: "!text-steel" } }}
        />
      </body>
    </html>
  );
}
