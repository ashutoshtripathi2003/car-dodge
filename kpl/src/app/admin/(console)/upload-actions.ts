"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { adminAction } from "@/lib/admin-action";
import { MEDIA_FOLDERS, isR2Path, type MediaFolder } from "@/lib/file-paths";
import { r2UploadTarget, signPaths } from "@/lib/storage";
import type { Permission } from "@/lib/types";
import type { UploadTarget } from "@/lib/upload-client";
import { AUDIO_MAX_MB, AUDIO_TYPES } from "@/lib/display-sounds";

const MB = 1024 * 1024;
const MEDIA_TYPES: Record<string, { ext: string; max: number }> = {
  "image/jpeg": { ext: "jpg", max: 8 * MB },
  "image/png": { ext: "png", max: 8 * MB },
  "image/webp": { ext: "webp", max: 8 * MB },
  "image/svg+xml": { ext: "svg", max: 8 * MB },
  "video/mp4": { ext: "mp4", max: 50 * MB },
};
const SOUND_TYPES: Record<string, { ext: string; max: number }> = Object.fromEntries(
  Object.entries(AUDIO_TYPES).map(([type, ext]) => [type, { ext, max: AUDIO_MAX_MB * MB }]));

/** Who may upload into each website media folder: the same rules as the storage policies. */
const FOLDER_PERMISSION: Record<MediaFolder, Permission[]> = {
  site: ["manage_settings", "manage_content"],
  teams: ["manage_teams", "manage_content"],
  sponsors: ["manage_content"],
  news: ["manage_content"],
  gallery: ["manage_content"],
  sounds: ["manage_settings"],
};

const request = z.object({ mime_type: z.string().max(100), size_bytes: z.number().int().positive() });

/**
 * Prepare an upload of public website media. With R2 set up this returns a
 * signed URL for exactly this file; otherwise the browser uploads to Supabase
 * Storage with the administrator's session, as before.
 */
export async function prepareMediaUpload(folder: MediaFolder, input: z.input<typeof request>) {
  const f = z.enum(MEDIA_FOLDERS).parse(folder);
  return adminAction<UploadTarget>(FOLDER_PERMISSION[f], async () => {
    const { mime_type, size_bytes } = request.parse(input);
    // Sound files go in sounds/ only, and nothing else does.
    const type = (f === "sounds" ? SOUND_TYPES : MEDIA_TYPES)[mime_type];
    if (!type) return { ok: false as const, error: "This file type isn't supported here." };
    if (size_bytes > type.max) return { ok: false as const, error: `Choose a file smaller than ${type.max / MB} MB.` };
    const path = `${f}/${randomUUID()}.${type.ext}`;
    const r2 = await r2UploadTarget("public-media", path, mime_type, size_bytes);
    return r2 ? { kind: "r2" as const, ...r2 } : { kind: "supabase" as const, path };
  });
}

const PHOTO_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Prepare an upload of a player photo by an administrator (private files). */
export async function preparePlayerPhotoUpload(input: z.input<typeof request>) {
  return adminAction<UploadTarget>("review_players", async () => {
    const { mime_type, size_bytes } = request.parse(input);
    const ext = PHOTO_EXT[mime_type];
    if (!ext) return { ok: false as const, error: "Choose a JPG, PNG or WebP image." };
    if (size_bytes > 10 * MB) return { ok: false as const, error: "Choose an image smaller than 10 MB." };
    const path = `admin/${randomUUID()}.${ext}`;
    const r2 = await r2UploadTarget("player-photos", path, mime_type, size_bytes);
    return r2 ? { kind: "r2" as const, ...r2 } : { kind: "supabase" as const, path };
  });
}

/**
 * Signed links for player photos stored in R2, for the auction room and big
 * screen. Photos in Supabase Storage are signed in the browser as before.
 */
export async function signPlayerPhotos(paths: string[]) {
  return adminAction<Record<string, string>>("view_players", async () => {
    const list = z.array(z.string().max(300)).max(60).parse(paths).filter(isR2Path);
    return signPaths("player-photos", list, 3600);
  });
}
