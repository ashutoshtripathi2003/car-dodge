import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Create short-lived signed URLs for private player media. Call only after the
 * caller is allowed to see these files (public squads, or an authorised admin).
 */
export async function signPaths(bucket: "player-photos" | "player-documents", paths: (string | null | undefined)[], expiresIn = 3600) {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!unique.length) return {} as Record<string, string>;
  try {
    const { data, error } = await createAdminClient().storage.from(bucket).createSignedUrls(unique, expiresIn);
    if (error || !data) return {};
    const out: Record<string, string> = {};
    for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
    return out;
  } catch (e) {
    console.error("signPaths failed", e);
    return {};
  }
}
