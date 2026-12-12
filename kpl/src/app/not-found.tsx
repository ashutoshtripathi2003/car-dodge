import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-ink px-6 text-center">
      <div>
        <p className="font-display text-[9rem] font-black leading-none text-metal">404</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold">This page is out of the ground</h1>
        <p className="mt-3 text-mist">The link may be old, or the page may have moved.</p>
        <Link href="/" className={buttonClass("gold", "lg", "mt-8")}>Go to the home page</Link>
      </div>
    </main>
  );
}
