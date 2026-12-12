import type { Metadata } from "next";
import { KplCrest } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Control Centre sign-in", robots: { index: false, follow: false } };

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-ink lg:grid-cols-[1fr_minmax(440px,560px)]">
      <div className="relative hidden overflow-hidden border-r border-line bg-[radial-gradient(80%_70%_at_30%_20%,#16255a_0%,#0a1330_50%,#04060c_100%)] lg:block">
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[repeating-linear-gradient(90deg,transparent_0_70px,rgba(255,255,255,0.025)_70px_140px)]" aria-hidden />
        <div className="relative flex h-full flex-col justify-between p-14">
          <KplCrest className="size-16" />
          <div>
            <p className="font-display text-7xl font-black leading-[0.9] text-paper">
              KPL 2027
              <br />
              <span className="text-metal">Control Centre</span>
            </p>
            <p className="mt-5 max-w-sm text-mist">Registrations, squads, the live auction and match day, run from one place.</p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center px-6 py-14">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </main>
  );
}
