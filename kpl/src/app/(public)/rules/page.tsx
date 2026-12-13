import type { Metadata } from "next";
import { getPage } from "@/lib/public-data";
import { ContentPage } from "../content-page";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getPage("rules"))?.title ?? "Rules & regulations" };
}

export default function Page() {
  return <ContentPage pageKey="rules" />;
}
