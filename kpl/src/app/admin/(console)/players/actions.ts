"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { adminPlayerSchema } from "@/lib/validation";
import { PAYMENT_STATUSES, REGISTRATION_STATUSES } from "@/lib/labels";
import { deleteStoredFiles, signPath } from "@/lib/storage";
import { R2_PREFIX } from "@/lib/file-paths";

/** A photo an administrator uploaded (see upload-actions), in Supabase Storage or R2. */
const ADMIN_PHOTO = new RegExp(`^(${R2_PREFIX})?admin/[0-9a-f-]{36}\\.(jpg|png|webp)$`);

const ids = z.array(z.uuid()).min(1, "Select at least one player").max(1000);
const REVALIDATE = ["/admin/players", "/admin"];

export async function bulkSetStatus(input: { ids: string[]; status: string; reason?: string }) {
  return adminAction("review_players", async ({ supabase, audit }) => {
    const p = z.object({ ids, status: z.enum(REGISTRATION_STATUSES), reason: z.string().trim().max(1000).optional() }).parse(input);
    if ((p.status === "rejected" || p.status === "incomplete") && !p.reason) {
      return { ok: false as const, error: "Add a note for the player explaining what is missing or why.", fieldErrors: { reason: ["Required for this status"] } };
    }
    const n = must(await supabase.rpc("set_players_status", { p_player_ids: p.ids, p_status: p.status, p_reason: p.reason || null })) as number;
    await audit("players.bulk_status", "players", null, { count: n, status: p.status, ids: p.ids });
    return { ok: true as const, data: n, message: `${n} player${n === 1 ? "" : "s"} updated.` };
  }, { revalidate: REVALIDATE });
}

export async function bulkSetEligibility(input: { ids: string[]; eligible: boolean }) {
  return adminAction("review_players", async ({ supabase, audit }) => {
    const p = z.object({ ids, eligible: z.boolean() }).parse(input);
    const n = must(await supabase.rpc("set_players_eligibility", { p_player_ids: p.ids, p_eligible: p.eligible })) as number;
    await audit("players.bulk_eligibility", "players", null, { count: n, eligible: p.eligible, ids: p.ids });
    return { ok: true as const, data: n, message: `${n} player${n === 1 ? "" : "s"} ${p.eligible ? "marked auction-eligible" : "removed from auction eligibility"}.` };
  }, { revalidate: REVALIDATE });
}

export async function bulkSetArchived(input: { ids: string[]; archived: boolean }) {
  return adminAction("review_players", async ({ supabase }) => {
    const p = z.object({ ids, archived: z.boolean() }).parse(input);
    const patch = p.archived ? { is_archived: true, auction_eligible: false } : { is_archived: false };
    const rows = must(await supabase.from("players").update(patch).in("id", p.ids).select("id"));
    const n = rows?.length ?? 0;
    return { ok: true as const, data: n, message: `${n} player${n === 1 ? "" : "s"} ${p.archived ? "archived" : "restored"}.` };
  }, { revalidate: REVALIDATE });
}

/** Permanently delete players and their files. Super Admin only; the database checks again. */
export async function deletePlayers(input: { ids: string[] }) {
  return adminAction("manage_settings", async ({ supabase }) => {
    const p = z.object({ ids: ids.max(500) }).parse(input);
    const res = must(await supabase.rpc("delete_players", { p_player_ids: p.ids })) as {
      deleted: number;
      files: { bucket: "player-photos" | "player-documents"; path: string }[];
    };
    const failed = await deleteStoredFiles(res.files);
    const n = res.deleted;
    const msg = `${n} player${n === 1 ? "" : "s"} deleted permanently.`;
    return { ok: true as const, data: n, message: failed ? `${msg} ${failed} file${failed === 1 ? "" : "s"} could not be removed from storage.` : msg };
  }, { revalidate: [...REVALIDATE, "/"] });
}

type PlayerInput = z.infer<typeof adminPlayerSchema>;

function cleanPlayer(d: Omit<PlayerInput, "status" | "payment_status">) {
  return {
    full_name: d.full_name,
    flat_number: d.flat_number,
    mobile: d.mobile,
    jersey_name: d.jersey_name,
    tshirt_size: d.tshirt_size,
    playing_role: d.playing_role,
    payment_utr: d.payment_utr,
  };
}

type Client = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/** Friendly duplicate messages before the database's unique indexes would refuse the row. */
async function duplicateCheck(supabase: Client, d: { full_name: string; flat_number: string; payment_utr: string | null }, exceptId?: string) {
  let q = supabase.from("players").select("id, registration_id, full_name, flat_number").ilike("full_name", d.full_name.replace(/[%_\\]/g, "")).eq("flat_number", d.flat_number);
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q.limit(1);
  if (data?.length) return `${data[0].registration_id} is already registered with this name and flat number.`;
  if (d.payment_utr) {
    let u = supabase.from("players").select("registration_id, full_name").eq("payment_utr", d.payment_utr);
    if (exceptId) u = u.neq("id", exceptId);
    const { data: utr } = await u.limit(1);
    if (utr?.length) return `UPI reference ${d.payment_utr} is already used by ${utr[0].registration_id} (${utr[0].full_name}).`;
  }
  return null;
}

export async function updatePlayer(id: string, input: unknown) {
  return adminAction("review_players", async ({ supabase }) => {
    z.uuid().parse(id);
    const d = adminPlayerSchema.omit({ status: true, payment_status: true }).parse(input);
    const dup = await duplicateCheck(supabase, d, id);
    if (dup) return { ok: false as const, error: dup };
    must(await supabase.from("players").update(cleanPlayer(d)).eq("id", id).select("id").single());
    return { ok: true as const, message: "Player details saved." };
  }, { revalidate: [`/admin/players/${id}`, "/admin/players"] });
}

export async function setPlayerStatus(id: string, status: string, reason?: string) {
  return bulkSetStatus({ ids: [id], status, reason });
}

export async function createPlayer(input: unknown, photoPath?: string | null) {
  return adminAction("review_players", async ({ supabase, ctx }) => {
    const d = adminPlayerSchema.parse(input);
    const dup = await duplicateCheck(supabase, d);
    if (dup) return { ok: false as const, error: dup };
    if (photoPath && !ADMIN_PHOTO.test(photoPath)) return { ok: false as const, error: "The photo upload is not valid. Upload it again." };
    const row = must(
      await supabase
        .from("players")
        .insert({
          ...cleanPlayer(d),
          payment_status: d.payment_status,
          status: d.status,
          source: "admin",
          photo_path: photoPath ?? null,
          consent_at: null,
          reviewed_by: ctx.userId,
        })
        .select("id, registration_id")
        .single(),
    ) as { id: string; registration_id: string };
    return { ok: true as const, data: row, message: `${row.registration_id} created.` };
  }, { revalidate: REVALIDATE });
}

export async function setPlayerPhoto(id: string, path: string | null, kind: "photo" | "action_photo") {
  return adminAction("review_players", async ({ supabase }) => {
    z.uuid().parse(id);
    if (path && !ADMIN_PHOTO.test(path)) return { ok: false as const, error: "The photo upload is not valid." };
    must(await supabase.from("players").update(kind === "photo" ? { photo_path: path } : { action_photo_path: path }).eq("id", id).select("id").single());
    return { ok: true as const, message: "Photo updated." };
  }, { revalidate: [`/admin/players/${id}`] });
}

export async function addNote(id: string, note: string) {
  return adminAction("review_players", async ({ supabase, audit }) => {
    const p = z.object({ id: z.uuid(), note: z.string().trim().min(1, "Write a note").max(2000) }).parse({ id, note });
    must(await supabase.from("player_notes").insert({ player_id: p.id, note: p.note }));
    await audit("player.note_added", "player", p.id, {});
    return { ok: true as const, message: "Note added." };
  }, { revalidate: [`/admin/players/${id}`] });
}

/** Short-lived link to a private document, issued with the administrator's own storage permissions. */
export async function openDocument(docId: string) {
  return adminAction("view_players", async ({ supabase, audit }) => {
    z.uuid().parse(docId);
    const doc = must(await supabase.from("player_documents").select("id, player_id, file_path, file_name").eq("id", docId).single()) as {
      id: string; player_id: string; file_path: string; file_name: string;
    };
    const url = await signPath("player-documents", doc.file_path, 60, supabase);
    if (!url) return { ok: false as const, error: "The document could not be opened." };
    await audit("player.document_viewed", "player", doc.player_id, { document: doc.file_name });
    return { ok: true as const, data: url };
  });
}

/** Mark payments verified (matched with the bank), rejected (not found) or paid offline. */
export async function setPaymentStatus(input: { ids: string[]; status: string; note?: string }) {
  return adminAction("review_players", async ({ supabase }) => {
    const p = z
      .object({ ids, status: z.enum(PAYMENT_STATUSES).exclude(["pending"]), note: z.string().trim().max(500).optional() })
      .parse(input);
    if (p.status === "rejected" && !p.note) {
      return { ok: false as const, error: "Tell the player why, for example that the reference number was not found.", fieldErrors: { note: ["Required when rejecting a payment"] } };
    }
    const n = must(await supabase.rpc("set_payment_status", { p_player_ids: p.ids, p_status: p.status, p_note: p.note || null })) as number;
    const what = p.status === "verified" ? "verified" : p.status === "rejected" ? "marked not found" : "marked paid offline";
    return { ok: true as const, data: n, message: `${n} payment${n === 1 ? "" : "s"} ${what}.` };
  }, { revalidate: [...REVALIDATE, "/admin/players/payments"] });
}

/** Short-lived link to a player's payment screenshot. */
export async function openPaymentProof(playerId: string) {
  return adminAction("view_players", async ({ supabase, audit }) => {
    z.uuid().parse(playerId);
    const row = must(await supabase.from("players").select("id, payment_proof_path").eq("id", playerId).single()) as { id: string; payment_proof_path: string | null };
    if (!row.payment_proof_path) return { ok: false as const, error: "This player did not upload a screenshot." };
    const url = await signPath("player-documents", row.payment_proof_path, 60, supabase);
    if (!url) return { ok: false as const, error: "The screenshot could not be opened." };
    await audit("player.payment_proof_viewed", "player", row.id, {});
    return { ok: true as const, data: url };
  });
}

const statementRow = z.object({ utr: z.string().regex(/^\d{12}$/), amountOk: z.boolean() });

/**
 * Match UPI reference numbers found in a bank statement against registrations
 * still waiting for a payment check. Nothing is changed here; the administrator
 * confirms the matches afterwards.
 */
export async function matchStatement(input: { rows: { utr: string; amountOk: boolean }[] }) {
  return adminAction("review_players", async ({ supabase }) => {
    const rows = z.array(statementRow).max(20000).parse(input.rows);
    const byUtr = new Map<string, boolean>();
    for (const r of rows) byUtr.set(r.utr, (byUtr.get(r.utr) ?? false) || r.amountOk);
    const utrs = [...byUtr.keys()];
    const matches: { id: string; registration_id: string; full_name: string; flat_number: string | null; payment_utr: string; amountOk: boolean }[] = [];
    for (let i = 0; i < utrs.length; i += 300) {
      const chunk = utrs.slice(i, i + 300);
      const data = must(
        await supabase
          .from("players")
          .select("id, registration_id, full_name, flat_number, payment_utr")
          .eq("payment_status", "pending")
          .eq("is_archived", false)
          .in("payment_utr", chunk),
      ) as { id: string; registration_id: string; full_name: string; flat_number: string | null; payment_utr: string }[];
      for (const m of data) matches.push({ ...m, amountOk: byUtr.get(m.payment_utr) ?? false });
    }
    matches.sort((a, b) => a.registration_id.localeCompare(b.registration_id));
    return { ok: true as const, data: { matches, scanned: utrs.length } };
  });
}
