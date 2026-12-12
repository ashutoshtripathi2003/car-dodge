"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { REGISTRATION_STATUSES, PLAYING_ROLES, TSHIRT_SIZES } from "@/lib/labels";

const row = z.object({
  registration_id: z.string().regex(/^[A-Z0-9]{2,10}-\d{3,6}$/).nullable(),
  full_name: z.string().min(2).max(120),
  flat_number: z.string().regex(/^[A-Z0-9][A-Z0-9 /.-]{0,19}$/),
  jersey_name: z.string().regex(/^[A-Z][A-Z .'-]{0,14}$/).nullable(),
  tshirt_size: z.enum(TSHIRT_SIZES).nullable(),
  playing_role: z.enum(PLAYING_ROLES).nullable(),
  payment_utr: z.string().regex(/^\d{12}$/).nullable(),
});
export type ImportRow = z.infer<typeof row>;

export interface ImportResult {
  total: number; created: number; updated: number; skipped: number; errors: { row: number; error: string }[];
}

export async function importPlayers(input: { fileName: string; rows: ImportRow[]; status: string; markEligible: boolean; updateExisting: boolean }) {
  return adminAction("review_players", async ({ supabase }) => {
    const p = z.object({
      fileName: z.string().min(1).max(200),
      rows: z.array(row).min(1).max(2000),
      status: z.enum(REGISTRATION_STATUSES),
      markEligible: z.boolean(),
      updateExisting: z.boolean(),
    }).parse(input);
    const res = must(await supabase.rpc("import_players", {
      p_file_name: p.fileName,
      p_rows: p.rows,
      p_status: p.status,
      p_mark_eligible: p.markEligible && p.status === "approved",
      p_update_existing: p.updateExisting,
    })) as ImportResult;
    return res;
  }, { revalidate: ["/admin/players", "/admin"] });
}
