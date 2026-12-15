import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isR2Path, storageKey } from "@/lib/file-paths";
import { deleteR2, presignDownload, presignUpload, r2Enabled, readR2, type FileTarget } from "@/lib/r2";

type PrivateBucket = "player-photos" | "player-documents";
type StorageClient = Pick<ReturnType<typeof createAdminClient>, "storage">;

/**
 * Short-lived signed URLs for private player files, keyed by stored path.
 * Files in R2 are signed with the R2 keys; files in Supabase Storage with the
 * given client (the administrator's own session, so storage policies apply too),
 * or the service client when none is given.
 *
 * Call only after the caller is allowed to see these files (public squads, or
 * an authorised admin).
 */
export async function signPaths(bucket: PrivateBucket, paths: (string | null | undefined)[], expiresIn = 3600, as?: StorageClient) {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const out: Record<string, string> = {};
  if (!unique.length) return out;
  const inR2 = unique.filter(isR2Path);
  const inSupabase = unique.filter((p) => !isR2Path(p));
  await Promise.all([
    ...inR2.map(async (p) => {
      try {
        out[p] = await presignDownload(bucket, storageKey(p), expiresIn);
      } catch (e) {
        console.error("R2 signing failed", e);
      }
    }),
    (async () => {
      if (!inSupabase.length) return;
      try {
        const { data, error } = await (as ?? createAdminClient()).storage.from(bucket).createSignedUrls(inSupabase, expiresIn);
        if (error || !data) return;
        for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
      } catch (e) {
        console.error("signPaths failed", e);
      }
    })(),
  ]);
  return out;
}

/** One signed URL, or null. */
export async function signPath(bucket: PrivateBucket, path: string, expiresIn: number, as?: StorageClient) {
  return (await signPaths(bucket, [path], expiresIn, as))[path] ?? null;
}

/** Read a stored file on the server (for checks and PDFs). Null if it is missing. */
export async function readStoredFile(bucket: FileTarget, path: string, as?: StorageClient): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (isR2Path(path)) return readR2(bucket, storageKey(path));
  const { data, error } = await (as ?? createAdminClient()).storage.from(bucket).download(path);
  if (error || !data) return null;
  return { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type };
}

/**
 * Where the browser should upload a new file: a signed R2 URL when R2 is set
 * up, otherwise null and the caller uses Supabase Storage as before.
 * Returns the path to store (with its "r2:" marker).
 */
export async function r2UploadTarget(bucket: FileTarget, path: string, contentType: string, size: number) {
  if (!r2Enabled()) return null;
  return { path: `r2:${path}`, url: await presignUpload(bucket, path, contentType, size) };
}

/**
 * Delete stored files from R2 or Supabase Storage. Call only after the caller
 * is authorised to delete them. Failures are logged and counted, not thrown, so
 * a missing file never blocks the rest.
 */
export async function deleteStoredFiles(files: { bucket: PrivateBucket; path: string }[]): Promise<number> {
  let failed = 0;
  const supa: Record<string, string[]> = {};
  await Promise.all(
    files.map(async (f) => {
      if (!isR2Path(f.path)) {
        (supa[f.bucket] ??= []).push(f.path);
        return;
      }
      try {
        await deleteR2(f.bucket, storageKey(f.path));
      } catch (e) {
        failed++;
        console.error("R2 delete failed", e);
      }
    }),
  );
  for (const [bucket, paths] of Object.entries(supa)) {
    const { error } = await createAdminClient().storage.from(bucket).remove(paths);
    if (error) {
      failed += paths.length;
      console.error("Storage delete failed", error);
    }
  }
  return failed;
}
