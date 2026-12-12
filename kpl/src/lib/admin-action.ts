import "server-only";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { assertPermission, ForbiddenError, type AdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { fieldErrors } from "@/lib/validation";
import { auditAs } from "@/lib/request";
import type { Permission } from "@/lib/types";

type Supa = Awaited<ReturnType<typeof createClient>>;

export interface ActionKit {
  ctx: AdminContext;
  supabase: Supa;
  /** Record an entry in the audit log, attributed to this administrator. */
  audit: (action: string, entityType: string | null, entityId: string | null, details?: Record<string, unknown>) => Promise<void>;
}

/** Throw database errors so the wrapper can turn them into friendly messages. */
export function must<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/**
 * Run an administrator action. The permission is checked here on the server,
 * and again by the database (RLS policies and permission-checking RPCs),
 * because the queries run with the administrator's own session.
 */
export async function adminAction<T = undefined>(
  permission: Permission | Permission[],
  fn: (kit: ActionKit) => Promise<T | ActionResult<T>>,
  opts: { revalidate?: string[]; message?: string } = {},
): Promise<ActionResult<T>> {
  try {
    const ctx = await assertPermission(permission);
    const supabase = await createClient();
    const audit: ActionKit["audit"] = (action, entityType, entityId, details = {}) =>
      auditAs(ctx.userId, action, entityType, entityId, details);
    const out = await fn({ ctx, supabase, audit });
    for (const p of opts.revalidate ?? []) revalidatePath(p, p.endsWith("]") ? "page" : "layout");
    if (out && typeof out === "object" && "ok" in (out as object)) return out as ActionResult<T>;
    return { ok: true, data: out as T, message: opts.message };
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrors(e) };
    // Let Next.js redirects/notFound propagate.
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    console.error("admin action failed", e);
    return { ok: false, error: friendlyError(e) };
  }
}
