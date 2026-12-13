// Public configuration. NEXT_PUBLIC_* values are inlined at build time, so they
// must be referenced literally.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
/** Public address of the R2 bucket for website media, e.g. https://pub-xxxx.r2.dev (no secret). */
export const R2_PUBLIC_URL = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "").trim().replace(/\/$/, "");
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function publicStorageUrl(path: string | null | undefined) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (path.startsWith("r2:")) return R2_PUBLIC_URL ? `${R2_PUBLIC_URL}/${path.slice(3).split("/").map(encodeURIComponent).join("/")}` : null;
  return `${SUPABASE_URL}/storage/v1/object/public/public-media/${path.split("/").map(encodeURIComponent).join("/")}`;
}
