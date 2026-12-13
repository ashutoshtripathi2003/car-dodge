"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { adminAction } from "@/lib/admin-action";
import { R2_PUBLIC_URL } from "@/lib/env";
import { deleteR2, presignUpload, r2Enabled, readR2 } from "@/lib/r2";

const TEST_DIR = "_storage-test";
const key = z.string().regex(new RegExp(`^${TEST_DIR}/[0-9a-f-]{36}\\.txt$`));

/**
 * Start a storage check from Settings: two signed upload URLs (one per R2
 * bucket) and the public address the browser will read back. Super Admins only.
 */
export async function prepareStorageTest(size: number) {
  return adminAction<{ key: string; privateUrl: string; publicUrl: string; publicReadUrl: string }>("manage_settings", async () => {
    if (!r2Enabled()) return { ok: false as const, error: "Cloudflare R2 is not set up yet. Add the R2 settings in Netlify first." };
    const bytes = z.number().int().min(1).max(200).parse(size);
    const k = `${TEST_DIR}/${randomUUID()}.txt`;
    return {
      key: k,
      privateUrl: await presignUpload("player-documents", k, "text/plain", bytes, 300),
      publicUrl: await presignUpload("public-media", k, "text/plain", bytes, 300),
      publicReadUrl: `${R2_PUBLIC_URL}/${k}`,
    };
  });
}

/** Finish the check: the server reads both test files back, then deletes them. */
export async function finishStorageTest(k: string, expected: string) {
  return adminAction("manage_settings", async () => {
    const path = key.parse(k);
    const text = (f: Awaited<ReturnType<typeof readR2>>) => (f ? new TextDecoder().decode(f.bytes) : null);
    const [priv, pub] = await Promise.all([
      readR2("player-documents", path).then(text, () => null),
      readR2("public-media", path).then(text, () => null),
    ]);
    await Promise.allSettled([deleteR2("player-documents", path), deleteR2("public-media", path)]);
    return { privateOk: priv === expected, publicOk: pub === expected };
  });
}
