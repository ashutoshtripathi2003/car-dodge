"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { albumSchema, announcementSchema, faqSchema, fixtureSchema, resultSchema, sponsorSchema } from "@/lib/validation";
import { istLocalToIso } from "@/lib/format";
import { mediaPathPattern } from "@/lib/file-paths";

const SITE = ["/"]; // revalidates every public page (layout scope)
const media = (folder: string) => z.string().regex(mediaPathPattern(folder, "jpg|png|webp|svg|mp4"), "Upload the file again").nullable().optional();
const uuid = z.uuid();

// News & updates ------------------------------------------------------------
export async function saveAnnouncement(id: string | null, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const d = announcementSchema.extend({ cover_path: media("news") }).parse(input);
    const row = { ...d, excerpt: d.excerpt ?? null, cover_path: d.cover_path ?? null };
    if (id) {
      uuid.parse(id);
      must(await supabase.from("announcements").update(row).eq("id", id).select("id").single());
      return { ok: true as const, data: { id }, message: d.is_published ? "Update saved and live." : "Draft saved." };
    }
    const created = must(await supabase.from("announcements").insert(row).select("id").single()) as { id: string };
    return { ok: true as const, data: created, message: d.is_published ? "Update published." : "Draft saved." };
  }, { revalidate: [...SITE, "/admin/news"] });
}

export async function deleteAnnouncement(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("announcements").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Update deleted." };
  }, { revalidate: [...SITE, "/admin/news"] });
}

// Website pages & FAQs --------------------------------------------------------
export async function savePage(key: string, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const k = z.string().regex(/^[a-z_]+$/).parse(key);
    const d = z.object({ title: z.string().trim().min(2).max(120), subtitle: z.string().trim().max(300).nullable(), body: z.string().max(30000) }).parse(input);
    must(await supabase.from("site_pages").update(d).eq("key", k).select("key").single());
    return { ok: true as const, message: "Page saved." };
  }, { revalidate: [...SITE, "/admin/pages"] });
}

export async function saveFaq(id: string | null, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const d = faqSchema.parse(input);
    if (id) must(await supabase.from("faqs").update(d).eq("id", uuid.parse(id)).select("id").single());
    else must(await supabase.from("faqs").insert(d));
    return { ok: true as const, message: "FAQ saved." };
  }, { revalidate: [...SITE, "/admin/pages"] });
}

export async function deleteFaq(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("faqs").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "FAQ deleted." };
  }, { revalidate: [...SITE, "/admin/pages"] });
}

// Sponsors -------------------------------------------------------------------
export async function saveSponsor(id: string | null, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const d = sponsorSchema.extend({ logo_path: media("sponsors") }).parse(input);
    const row = { ...d, website_url: d.website_url ?? null, logo_path: d.logo_path ?? null };
    if (id) must(await supabase.from("sponsors").update(row).eq("id", uuid.parse(id)).select("id").single());
    else must(await supabase.from("sponsors").insert(row));
    return { ok: true as const, message: "Sponsor saved." };
  }, { revalidate: [...SITE, "/admin/sponsors"] });
}

export async function deleteSponsor(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("sponsors").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Sponsor removed." };
  }, { revalidate: [...SITE, "/admin/sponsors"] });
}

// Gallery --------------------------------------------------------------------
export async function saveAlbum(id: string | null, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const d = albumSchema.extend({ cover_path: media("gallery"), sort_order: z.coerce.number().int().default(0) }).parse(input);
    const row = { ...d, description: d.description ?? null, cover_path: d.cover_path ?? null };
    if (id) {
      must(await supabase.from("gallery_albums").update(row).eq("id", uuid.parse(id)).select("id").single());
      return { ok: true as const, data: { id }, message: "Album saved." };
    }
    const created = must(await supabase.from("gallery_albums").insert(row).select("id").single()) as { id: string };
    return { ok: true as const, data: created, message: "Album created." };
  }, { revalidate: [...SITE, "/admin/gallery"] });
}

export async function deleteAlbum(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("gallery_albums").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Album deleted." };
  }, { revalidate: [...SITE, "/admin/gallery"] });
}

export async function addGalleryItems(albumId: string, items: { kind: "image" | "video"; file_path?: string | null; video_url?: string | null; caption?: string | null }[]) {
  return adminAction("manage_content", async ({ supabase }) => {
    const aid = uuid.parse(albumId);
    const parsed = z.array(z.object({
      kind: z.enum(["image", "video"]),
      file_path: media("gallery"),
      video_url: z.url("Enter a full video link").nullable().optional(),
      caption: z.string().trim().max(300).nullable().optional(),
    }).refine((i) => i.file_path || i.video_url, "Add a file or a video link")).min(1).max(50).parse(items);
    const { count } = await supabase.from("gallery_items").select("id", { count: "exact", head: true }).eq("album_id", aid);
    must(await supabase.from("gallery_items").insert(parsed.map((p, i) => ({ ...p, album_id: aid, sort_order: (count ?? 0) + i, file_path: p.file_path ?? null, video_url: p.video_url ?? null, caption: p.caption || null }))));
    return { ok: true as const, message: `${parsed.length} item${parsed.length === 1 ? "" : "s"} added.` };
  }, { revalidate: [...SITE, `/admin/gallery/${albumId}`] });
}

export async function updateGalleryItem(id: string, caption: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("gallery_items").update({ caption: z.string().trim().max(300).parse(caption) || null }).eq("id", uuid.parse(id)).select("id").single());
    return { ok: true as const, message: "Caption saved." };
  }, { revalidate: SITE });
}

export async function deleteGalleryItem(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("gallery_items").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Item removed." };
  }, { revalidate: SITE });
}

// Contact messages -----------------------------------------------------------
export async function setMessageRead(id: string, read: boolean) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("contact_messages").update({ is_read: read }).eq("id", uuid.parse(id)).select("id").single());
    return { ok: true as const };
  }, { revalidate: ["/admin/messages"] });
}

export async function deleteMessage(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("contact_messages").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Message deleted." };
  }, { revalidate: ["/admin/messages"] });
}

// Fixtures & results -----------------------------------------------------------
export async function saveFixture(id: string | null, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const d = fixtureSchema.parse(input);
    if (!d.team_a_id && !d.team_a_label) return { ok: false as const, error: "Choose team A or enter a placeholder such as “Winner Q1”.", fieldErrors: { team_a_id: ["Required"] } };
    if (!d.team_b_id && !d.team_b_label) return { ok: false as const, error: "Choose team B or enter a placeholder.", fieldErrors: { team_b_id: ["Required"] } };
    const row = { ...d, starts_at: istLocalToIso(d.starts_at), team_a_label: d.team_a_label ?? null, team_b_label: d.team_b_label ?? null, notes: d.notes ?? null };
    if (id) must(await supabase.from("fixtures").update(row).eq("id", uuid.parse(id)).select("id").single());
    else must(await supabase.from("fixtures").insert(row));
    return { ok: true as const, message: "Fixture saved." };
  }, { revalidate: [...SITE, "/admin/fixtures"] });
}

export async function deleteFixture(id: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    must(await supabase.from("fixtures").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Fixture deleted." };
  }, { revalidate: [...SITE, "/admin/fixtures"] });
}

export async function saveResult(fixtureId: string, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const fid = uuid.parse(fixtureId);
    const d = resultSchema.parse(input);
    const row = {
      fixture_id: fid, ...d, winner_team_id: d.result_type === "normal" ? d.winner_team_id : null,
      summary: d.summary ?? null, player_of_match_name: d.player_of_match_name ?? null, highlights: d.highlights ?? null, highlights_url: d.highlights_url ?? null,
    };
    must(await supabase.from("match_results").upsert(row));
    must(await supabase.from("fixtures").update({ status: "completed" }).eq("id", fid).select("id").single());
    return { ok: true as const, message: "Result saved. The points table has been updated." };
  }, { revalidate: [...SITE, "/admin/fixtures"] });
}

export async function deleteResult(fixtureId: string) {
  return adminAction("manage_content", async ({ supabase }) => {
    const fid = uuid.parse(fixtureId);
    must(await supabase.from("match_results").delete().eq("fixture_id", fid));
    must(await supabase.from("fixtures").update({ status: "scheduled" }).eq("id", fid).select("id").single());
    return { ok: true as const, message: "Result removed." };
  }, { revalidate: [...SITE, "/admin/fixtures"] });
}
