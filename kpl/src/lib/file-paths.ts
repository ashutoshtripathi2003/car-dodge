/**
 * Stored file paths. Files saved in Cloudflare R2 are stored with an "r2:"
 * prefix ("r2:teams/<uuid>.png"); paths without it are in Supabase Storage.
 * Old files keep working after the switch to R2, because each path says where
 * its file lives.
 */
export const R2_PREFIX = "r2:";

export const isR2Path = (path: string) => path.startsWith(R2_PREFIX);

/** The path inside the bucket, without the "r2:" marker. */
export const storageKey = (path: string) => (isR2Path(path) ? path.slice(R2_PREFIX.length) : path);

/** Folders the admin console uploads public website media to. */
export const MEDIA_FOLDERS = ["site", "teams", "sponsors", "news", "gallery", "sounds"] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

/** A validated "<folder>/<uuid>.<ext>" path, optionally stored in R2. */
export function mediaPathPattern(folder: string, exts: string) {
  return new RegExp(`^(${R2_PREFIX})?${folder}/[0-9a-f-]{36}\\.(${exts})$`);
}
