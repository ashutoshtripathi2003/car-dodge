import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/format";
import { PlayerImport } from "./wizard";

export const metadata: Metadata = { title: "Import players" };

export default async function ImportPage() {
  await requireAdmin("review_players");
  const supabase = await createClient();
  const { data: batches } = await supabase.from("import_batches").select("id, file_name, total_rows, created_count, updated_count, skipped_count, created_at").order("created_at", { ascending: false }).limit(10);
  return (
    <>
      <PageHeader title="Import players" description="Bring in offline registrations from Excel or CSV. Duplicates are matched by Registration ID, mobile, email, or name with date of birth." />
      <Panel className="p-6"><PlayerImport /></Panel>
      {batches && batches.length > 0 && (
        <Panel className="mt-6">
          <PanelHeader title="Previous imports" />
          <ul className="divide-y divide-line text-sm">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                <span className="font-medium">{b.file_name}</span>
                <span className="text-steel">{b.created_count} added, {b.updated_count} updated, {b.skipped_count} skipped of {b.total_rows}, {formatDateTime(b.created_at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
