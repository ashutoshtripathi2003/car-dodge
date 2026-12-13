/** Browser side of an R2 upload: send the file to the signed URL the server issued. */
export async function putToSignedUrl(url: string, file: Blob) {
  let res: Response;
  try {
    // The content type is part of the signature, so it must match exactly.
    res = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  } catch {
    throw new Error("The upload did not finish. Check your connection and try again.");
  }
  if (!res.ok) throw new Error("The upload did not finish. Try again in a minute.");
}

/** What the server hands back for an upload: either a signed R2 URL, or a path to upload to Supabase Storage. */
export type UploadTarget = { kind: "r2"; path: string; url: string } | { kind: "supabase"; path: string };
