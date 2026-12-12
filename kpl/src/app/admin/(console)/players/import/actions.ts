"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { REGISTRATION_STATUSES, PLAYING_ROLES, BATTING_STYLES, BOWLING_STYLES, SKILL_LEVELS } from "@/lib/labels";

const row = z.object({
  registration_id: z.string().regex(/^[A-Z0-9]{2,10}-\d{3,6}$/).nullable(),
  full_name: z.string().min(2).max(120),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mobile: z.string().regex(/^[6-9]\d{9}$/),
  whatsapp: z.string().regex(/^[6-9]\d{9}$/).nullable(),
  email: z.email().nullable(),
  city: z.string().max(80).nullable(),
  playing_role: z.enum(PLAYING_ROLES),
  batting_style: z.enum(BATTING_STYLES).nullable(),
  bowling_style: z.enum(BOWLING_STYLES).nullable(),
  skill_level: z.enum(SKILL_LEVELS).nullable(),
  experience_years: z.number().int().min(0).max(60).nullable(),
  experience_summary: z.string().max(2000).nullable(),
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
