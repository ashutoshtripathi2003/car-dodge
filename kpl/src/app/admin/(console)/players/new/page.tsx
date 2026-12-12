import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { PageHeader, Panel } from "@/components/ui/misc";
import { NewPlayerForm } from "./form";

export const metadata: Metadata = { title: "Add player" };

export default async function NewPlayerPage() {
  await requireAdmin("review_players");
  return (
    <>
      <PageHeader title="Add a player" description="For walk-in or offline registrations. A Registration ID is assigned automatically and duplicates are blocked." />
      <Panel className="p-6"><NewPlayerForm /></Panel>
    </>
  );
}
