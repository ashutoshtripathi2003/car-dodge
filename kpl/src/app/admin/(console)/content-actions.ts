"use server";

import { z } from "zod";
import { adminAction, must } from "@/lib/admin-action";
import { albumSchema, sponsorSchema } from "@/lib/validation";
import { mediaPathPattern } from "@/lib/file-paths";

const SITE = ["/"]; // revalidates every public page (layout scope)
const media = (folder: string) => z.string().regex(mediaPathPattern(folder, "jpg|png|webp|svg|mp4"), "Upload the file again").nullable().optional();
const uuid = z.uuid();

// Website pages --------------------------------------------------------
export async function savePage(key: string, input: unknown) {
  return adminAction("manage_content", async ({ supabase }) => {
    const k = z.string().regex(/^[a-z_]+$/).parse(key);
    const d = z.object({ title: z.string().trim().min(2).max(120), subtitle: z.string().trim().max(300).nullable(), body: z.string().max(30000) }).parse(input);
    must(await supabase.from("site_pages").update(d).eq("key", k).select("key").single());
    return { ok: true as const, message: "Page saved." };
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
