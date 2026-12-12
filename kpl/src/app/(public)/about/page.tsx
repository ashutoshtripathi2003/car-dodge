import type { Metadata } from "next";
import { AboutPage } from "./about-page";

export const revalidate = 60;
export const metadata: Metadata = { title: "About KPL" };

export default function Page() {
  return <AboutPage pageKey="about" current="/about" />;
}
