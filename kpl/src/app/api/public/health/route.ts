import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pingR2, r2Enabled } from "@/lib/r2";

export const dynamic = "force-dynamic";

/**
 * Daily check-in (see .github/workflows/keep-alive.yml). Reading one row keeps
 * a free Supabase project from pausing for inactivity; the R2 check confirms
 * file storage still answers. Only "ok" or "failed" is returned, never details
 * or secrets. Answers 503 if anything fails, so the scheduled job fails and
 * GitHub emails the repository owner.
 */
export async function GET() {
  const checks: Record<string, "ok" | "failed" | "not used"> = { website: "ok", supabase: "failed", r2: "not used" };

  try {
    const { error } = await createAdminClient().from("site_settings").select("id").limit(1);
    if (!error) checks.supabase = "ok";
    else console.error("Health check: Supabase", error.message);
  } catch (e) {
    console.error("Health check: Supabase", e);
  }

  if (r2Enabled()) {
    try {
      await pingR2();
      checks.r2 = "ok";
    } catch (e) {
      checks.r2 = "failed";
      console.error("Health check: R2", e);
    }
  }

  const ok = !Object.values(checks).includes("failed");
  return NextResponse.json(
    { ok, ...checks, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
