"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { teamSchema } from "@/lib/validation";
import { mediaPathPattern } from "@/lib/file-paths";

const mediaPath = (folder: string) => z.string().regex(mediaPathPattern(folder, "jpg|png|webp")).nullable().optional();
const REVALIDATE = ["/admin/teams", "/teams", "/"];

function split(input: unknown) {
  const d = teamSchema.extend({ logo_path: mediaPath("teams") }).parse(input);
  const { owner_phone, owner_email, representative_phone, representative_email, ...team } = d;
  return {
    team: { ...team, owner_name: team.owner_name ?? null, representative_name: team.representative_name ?? null, description: team.description ?? null, logo_path: team.logo_path ?? null },
    contacts: { owner_phone: owner_phone ?? null, owner_email: owner_email ?? null, representative_phone: representative_phone ?? null, representative_email: representative_email ?? null },
  };
}

export async function createTeam(input: unknown) {
  return adminAction("manage_teams", async ({ supabase }) => {
    const { team, contacts } = split(input);
    const row = must(await supabase.from("teams").insert(team).select("id").single()) as { id: string };
    must(await supabase.from("team_contacts").upsert({ team_id: row.id, ...contacts }));
    return { ok: true as const, data: row, message: `${team.name} created.` };
  }, { revalidate: REVALIDATE });
}

export async function updateTeam(id: string, input: unknown) {
  return adminAction("manage_teams", async ({ supabase }) => {
    z.uuid().parse(id);
    const { team, contacts } = split(input);
    must(await supabase.from("teams").update(team).eq("id", id).select("id").single());
    must(await supabase.from("team_contacts").upsert({ team_id: id, ...contacts }));
    return { ok: true as const, message: "Team saved." };
  }, { revalidate: [...REVALIDATE, `/admin/teams/${id}`] });
}

export async function deleteTeam(id: string) {
  return adminAction("manage_teams", async ({ supabase }) => {
    z.uuid().parse(id);
    const { count } = await supabase.from("team_members").select("id", { count: "exact", head: true }).eq("team_id", id);
    if (count) return { ok: false as const, error: "Release every player from this squad before deleting the team." };
    must(await supabase.from("teams").delete().eq("id", id));
    return { ok: true as const, message: "Team deleted." };
  }, { revalidate: REVALIDATE });
}

export async function assignPlayer(input: { teamId: string; playerId: string; price: number; type: "direct" | "retained" }) {
  return adminAction("manage_teams", async ({ supabase }) => {
    const p = z.object({ teamId: z.uuid(), playerId: z.uuid(), price: z.number().int().min(0), type: z.enum(["direct", "retained"]) }).parse(input);
    must(await supabase.rpc("team_assign_player", { p_team: p.teamId, p_player: p.playerId, p_price: p.price, p_type: p.type }));
    return { ok: true as const, message: "Player added to the squad." };
  }, { revalidate: [...REVALIDATE, `/admin/teams/${input.teamId}`] });
}

export async function releasePlayer(memberId: string, teamId: string) {
  return adminAction("manage_teams", async ({ supabase }) => {
    z.uuid().parse(memberId);
    must(await supabase.rpc("team_release_player", { p_member: memberId }));
    return { ok: true as const, message: "Player released and purse restored." };
  }, { revalidate: [...REVALIDATE, `/admin/teams/${teamId}`] });
}

export async function setCaptain(teamId: string, playerId: string | null) {
  return adminAction("manage_teams", async ({ supabase }) => {
    z.uuid().parse(teamId);
    if (playerId) z.uuid().parse(playerId);
    must(await supabase.from("teams").update({ captain_player_id: playerId }).eq("id", teamId).select("id").single());
    return { ok: true as const, message: playerId ? "Captain set." : "Captain cleared." };
  }, { revalidate: [...REVALIDATE, `/admin/teams/${teamId}`] });
}

/** Approved players who are not in a squad, for the direct-signing picker. */
export async function searchAvailablePlayers(q: string) {
  return adminAction("manage_teams", async ({ supabase }) => {
    const term = z.string().trim().max(60).parse(q).replace(/[%,()*\\:."]/g, " ").trim();
    let query = supabase.from("admin_players").select("id, registration_id, full_name, playing_role, auction_status")
      .eq("status", "approved").eq("is_archived", false).is("team_id", null).not("auction_status", "in", "(queued,live)").order("full_name").limit(12);
    if (term) query = query.or(`full_name.ilike.%${term}%,registration_id.ilike.%${term}%`);
    return must(await query) as { id: string; registration_id: string; full_name: string; playing_role: string; auction_status: string }[];
  });
}
