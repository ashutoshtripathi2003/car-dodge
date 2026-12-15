import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { R2_PUBLIC_URL } from "@/lib/env";

/**
 * Cloudflare R2 file storage (S3-compatible). Used for new uploads when every
 * R2_* setting is present; otherwise files go to Supabase Storage as before.
 *
 * Two buckets:
 *  - a private bucket for player photos and documents. Nothing in it is ever
 *    public: files are reached only through links signed here, after the
 *    caller's permissions are checked;
 *  - a public bucket for website media (logos, news, gallery, payment QR),
 *    served from NEXT_PUBLIC_R2_PUBLIC_URL.
 *
 * The keys are server-only environment variables and never reach the browser.
 */

export type FileTarget = "player-photos" | "player-documents" | "public-media";

interface R2Config {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  privateBucket: string;
  publicBucket: string;
  publicUrl: string;
}

function config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const privateBucket = process.env.R2_PRIVATE_BUCKET?.trim();
  const publicBucket = process.env.R2_PUBLIC_BUCKET?.trim();
  // R2_ENDPOINT is only for testing against a local S3-compatible server.
  const endpoint = process.env.R2_ENDPOINT?.trim() || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  if (!endpoint || !accessKeyId || !secretAccessKey || !privateBucket || !publicBucket || !R2_PUBLIC_URL) return null;
  return { endpoint, accessKeyId, secretAccessKey, privateBucket, publicBucket, publicUrl: R2_PUBLIC_URL };
}

/** True when new uploads go to R2. */
export function r2Enabled() {
  return config() !== null;
}

/** What Settings shows about file storage. No secrets. */
export function r2Summary() {
  const c = config();
  const missing = [
    ["R2_ACCOUNT_ID", process.env.R2_ACCOUNT_ID || process.env.R2_ENDPOINT],
    ["R2_ACCESS_KEY_ID", process.env.R2_ACCESS_KEY_ID],
    ["R2_SECRET_ACCESS_KEY", process.env.R2_SECRET_ACCESS_KEY],
    ["R2_PRIVATE_BUCKET", process.env.R2_PRIVATE_BUCKET],
    ["R2_PUBLIC_BUCKET", process.env.R2_PUBLIC_BUCKET],
    ["NEXT_PUBLIC_R2_PUBLIC_URL", R2_PUBLIC_URL],
  ].filter(([, v]) => !v?.trim()).map(([k]) => k as string);
  return c
    ? { enabled: true as const, privateBucket: c.privateBucket, publicBucket: c.publicBucket, publicUrl: c.publicUrl, missing: [] }
    : { enabled: false as const, missing };
}

let cached: { key: string; client: S3Client } | null = null;
function client(c: R2Config) {
  const key = `${c.endpoint}|${c.accessKeyId}`;
  if (!cached || cached.key !== key) {
    cached = {
      key,
      client: new S3Client({
        region: "auto",
        endpoint: c.endpoint,
        forcePathStyle: true,
        credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
        // R2 does not use the newer optional checksums; keep presigned uploads plain.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      }),
    };
  }
  return cached.client;
}

function must() {
  const c = config();
  if (!c) throw new Error("R2 is not configured");
  return c;
}

/** Bucket and object key for a stored path (without its "r2:" marker). */
function locate(c: R2Config, target: FileTarget, key: string) {
  if (key.includes("..") || key.startsWith("/")) throw new Error("Invalid file path");
  return target === "public-media"
    ? { Bucket: c.publicBucket, Key: key }
    : { Bucket: c.privateBucket, Key: `${target}/${key}` };
}

/**
 * A short-lived URL the browser can PUT one file to. The content type and the
 * exact size are part of the signature, so the URL cannot be reused for a
 * different or larger file.
 */
export async function presignUpload(target: FileTarget, key: string, contentType: string, size: number, expiresIn = 600) {
  const c = must();
  const cmd = new PutObjectCommand({ ...locate(c, target, key), ContentType: contentType, ContentLength: size });
  return getSignedUrl(client(c), cmd, { expiresIn, signableHeaders: new Set(["content-type", "content-length"]) });
}

/** A short-lived link to read a private file. Call only after checking the caller may see it. */
export async function presignDownload(target: FileTarget, key: string, expiresIn = 3600) {
  const c = must();
  // R2 links are valid for at most 7 days.
  return getSignedUrl(client(c), new GetObjectCommand(locate(c, target, key)), { expiresIn: Math.min(expiresIn, 7 * 86400) });
}

/** Read a file on the server. Null when it does not exist. */
export async function readR2(target: FileTarget, key: string, maxBytes = 60 * 1024 * 1024): Promise<{ bytes: Uint8Array; type: string } | null> {
  const c = must();
  try {
    const res = await client(c).send(new GetObjectCommand(locate(c, target, key)));
    if (!res.Body || (res.ContentLength ?? 0) > maxBytes) return null;
    return { bytes: await res.Body.transformToByteArray(), type: res.ContentType ?? "application/octet-stream" };
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || (e as { name?: string }).name === "NoSuchKey") return null;
    throw e;
  }
}

export async function deleteR2(target: FileTarget, key: string) {
  const c = must();
  await client(c).send(new DeleteObjectCommand(locate(c, target, key)));
}

/** Check that both buckets answer with the configured keys. Throws if not. */
export async function pingR2() {
  const c = must();
  await Promise.all([c.privateBucket, c.publicBucket].map((Bucket) => client(c).send(new HeadBucketCommand({ Bucket }))));
}
