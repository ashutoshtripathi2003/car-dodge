import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export async function clientIp() {
  const h = await headers();
  return (
    h.get("x-real-ip") ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("cf-connecting-ip") ||
    "unknown"
  );
}

/**
 * Fixed-window rate limit stored in Postgres (works across serverless
 * instances). Returns true when the request is allowed.
 */
export async function rateLimit(bucket: string, identity: string, limit: number, windowSeconds: number) {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("hit_rate_limit", {
    p_key: `${bucket}:${identity}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("rate limit check failed", error.message);
    return true; // fail open on infrastructure errors; auth & DB rules still apply
  }
  return Boolean(data);
}

export async function auditAs(actorId: string | null, action: string, entityType: string | null, entityId: string | null, details: Record<string, unknown> = {}) {
  const supabase = createAdminClient();
  const ip = await clientIp();
  const { error } = await supabase.rpc("log_audit_as", {
    p_actor_id: actorId,
    p_action: action,
    p_entity_type: entityType,
    p_entity_id: entityId,
    p_details: details,
    p_ip: ip,
  });
  if (error) console.error("audit failed", error.message);
}
