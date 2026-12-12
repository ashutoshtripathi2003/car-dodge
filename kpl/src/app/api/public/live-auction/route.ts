import { NextResponse } from "next/server";
import { getLiveAuction } from "@/lib/public-data";
import { signPaths } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Read-only snapshot of the live auction for the public ticker. Only exposed
// when the organisers enable "Publish auction results".
export async function GET() {
  const live = await getLiveAuction();
  let photo: string | null = null;
  if (live?.photo_path) photo = (await signPaths("player-photos", [live.photo_path], 600))[live.photo_path] ?? null;
  return NextResponse.json(
    { live: live ? { ...live, photo_path: undefined, photo } : null, server_time: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
