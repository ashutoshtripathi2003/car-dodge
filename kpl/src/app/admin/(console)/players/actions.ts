"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { adminPlayerSchema, normalizeMobile } from "@/lib/validation";
import { REGISTRATION_STATUSES } from "@/lib/labels";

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

function cleanPlayer(d: z.infer<typeof adminPlayerSchema>) {
  return {
    full_name: d.full_name,
    date_of_birth: d.date_of_birth,
    gender: d.gender ?? null,
    mobile: d.mobile,
    whatsapp: d.whatsapp ?? null,
    email: d.email ?? null,
    city: d.city,
    address: d.address ?? null,
    playing_role: d.playing_role,
    batting_style: d.batting_style,
    bowling_style: d.bowling_style,
    experience_years: d.experience_years ?? null,
    experience_summary: d.experience_summary ?? null,
    previous_tournaments: d.previous_tournaments ?? null,
    achievements: d.achievements ?? null,
    preferred_position: d.preferred_position ?? null,
    skill_level: d.skill_level,
  };
}

async function duplicateCheck(supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>, d: { mobile: string; email?: string; full_name: string; date_of_birth: string }, exceptId?: string) {
  const mobile = normalizeMobile(d.mobile);
  let q = supabase.from("players").select("registration_id, full_name, mobile, email, date_of_birth")
    .or([`mobile.eq.${mobile}`, d.email ? `email.eq.${d.email.toLowerCase().replace(/[,()]/g, "")}` : null].filter(Boolean).join(","));
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q.limit(1);
  if (data?.length) {
    const m = data[0];
    return m.mobile === mobile
      ? `Mobile number already used by ${m.registration_id} (${m.full_name}).`
      : `Email already used by ${m.registration_id} (${m.full_name}).`;
  }
  return null;
}

export async function updatePlayer(id: string, input: unknown) {
  return adminAction("review_players", async ({ supabase }) => {
    z.uuid().parse(id);
    const d = adminPlayerSchema.omit({ status: true }).parse(input);
    const dup = await duplicateCheck(supabase, d, id);
    if (dup) return { ok: false as const, error: dup };
    must(await supabase.from("players").update(cleanPlayer({ ...d, status: "approved" })).eq("id", id).select("id").single());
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
    if (photoPath && !/^admin\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(photoPath)) return { ok: false as const, error: "The photo upload is not valid. Upload it again." };
    const row = must(
      await supabase
        .from("players")
        .insert({ ...cleanPlayer(d), status: d.status, source: "admin", photo_path: photoPath ?? null, consent_at: null, reviewed_by: ctx.userId })
        .select("id, registration_id")
        .single(),
    ) as { id: string; registration_id: string };
    return { ok: true as const, data: row, message: `${row.registration_id} created.` };
  }, { revalidate: REVALIDATE });
}

export async function setPlayerPhoto(id: string, path: string | null, kind: "photo" | "action_photo") {
  return adminAction("review_players", async ({ supabase }) => {
    z.uuid().parse(id);
    if (path && !/^admin\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path)) return { ok: false as const, error: "The photo upload is not valid." };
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
    const { data, error } = await supabase.storage.from("player-documents").createSignedUrl(doc.file_path, 60);
    if (error || !data) return { ok: false as const, error: "The document could not be opened." };
    await audit("player.document_viewed", "player", doc.player_id, { document: doc.file_name });
    return { ok: true as const, data: data.signedUrl };
  });
}
