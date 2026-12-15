import type { Metadata } from "next";
import Link from "next/link";
import { Plus, IndianRupee, Upload } from "lucide-react";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, EmptyState } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { filtersToSearch, PAGE_SIZE, parsePlayerFilters, playersQuery } from "@/lib/players-query";
import { PlayerFiltersBar } from "./filters";
import { PlayerTable, type PlayerRow } from "./player-table";
import { ExportPanel } from "./export-panel";

export const metadata: Metadata = { title: "Player database" };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireAdmin("view_players");
  const f = parsePlayerFilters(await searchParams);
  const supabase = await createClient();
  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count, error } = await playersQuery(
    supabase,
    f,
    "id, registration_id, full_name, flat_number, jersey_name, tshirt_size, playing_role, payment_status, payment_utr, status, auction_eligible, auction_status, team_short_name, is_archived, source, created_at",
    true,
  ).range(from, from + PAGE_SIZE - 1);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Player database"
        description="Everyone who registers is in and ready for the auction. Check payments from the Check payments page."
        actions={
          can(ctx, "review_players") && (
            <>
              <Link href="/admin/players/payments" className={buttonClass("outline")}><IndianRupee className="size-4" aria-hidden /> Check payments</Link>
              <Link href="/admin/players/import" className={buttonClass("outline")}><Upload className="size-4" aria-hidden /> Import</Link>
              <Link href="/admin/players/new" className={buttonClass("gold")}><Plus className="size-4" aria-hidden /> Add player</Link>
            </>
          )
        }
      />
      <PlayerFiltersBar filters={f} />
      <Panel className="mt-4 overflow-hidden">
        {error ? (
          <EmptyState title="Players could not be loaded">Refresh the page to try again.</EmptyState>
        ) : !data?.length ? (
          <EmptyState title={Object.values({ ...f, sort: undefined, page: undefined }).some(Boolean) ? "No players match these filters" : "No registrations yet"}>
            {Object.values({ ...f, sort: undefined, page: undefined }).some(Boolean) ? (
              <Link href="/admin/players" className="text-gold-light underline">Clear all filters</Link>
            ) : (
              "Registrations submitted on the website appear here. You can also add or import players."
            )}
          </EmptyState>
        ) : (
          <PlayerTable rows={data as unknown as PlayerRow[]} canReview={can(ctx, "review_players")} canDelete={can(ctx, "manage_settings")} />
        )}
        {total > 0 && (
          <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-steel" aria-label="Pages">
            <span>
              Showing {from + 1} to {Math.min(from + PAGE_SIZE, total)} of {total}
            </span>
            <span className="flex gap-2">
              {f.page > 1 && <Link className={buttonClass("ghost", "sm")} href={`/admin/players${filtersToSearch(f, { page: f.page - 1 })}`}>Previous</Link>}
              <span className="px-2 py-1.5">Page {f.page} of {pages}</span>
              {f.page < pages && <Link className={buttonClass("ghost", "sm")} href={`/admin/players${filtersToSearch(f, { page: f.page + 1 })}`}>Next</Link>}
            </span>
          </nav>
        )}
      </Panel>
      {can(ctx, "export_players") && <ExportPanel search={filtersToSearch(f, { page: undefined })} matching={total} />}
    </>
  );
}
