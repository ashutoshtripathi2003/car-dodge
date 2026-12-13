import { assertPermission, ForbiddenError } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { auditAs } from "@/lib/request";
import { brandedPdf, fileResponse, finishPdf } from "@/lib/export";
import { label } from "@/lib/labels";
import { readStoredFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const PAYMENT: Record<string, string> = { pending: "Waiting for a check", verified: "Verified", rejected: "Not found", offline: "Paid offline" };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx;
  try {
    ctx = await assertPermission("view_players");
  } catch (e) {
    return new Response(e instanceof ForbiddenError ? e.message : "Forbidden", { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data: p } = await supabase.from("admin_players").select("*").eq("id", id).maybeSingle();
  if (!p) return new Response("Not found", { status: 404 });

  const doc = brandedPdf(`Player profile: ${p.registration_id}`, `KPL 2027, generated for the organising committee`, "portrait");
  const W = doc.internal.pageSize.getWidth();

  // Photo, read with the administrator's own storage permissions.
  let textX = 12;
  if (p.photo_path) {
    const file = await readStoredFile("player-photos", p.photo_path, supabase).catch(() => null);
    if (file) {
      const bytes = file.bytes;
      const fmt = file.type.includes("png") ? "PNG" : file.type.includes("webp") ? "WEBP" : "JPEG";
      try {
        doc.addImage(bytes, fmt, 12, 34, 36, 45);
        textX = 54;
      } catch {
        /* unsupported image: skip */
      }
    }
  }
  doc.setTextColor(20, 24, 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(p.full_name, textX, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90, 100, 125);
  doc.text([p.flat_number && `Flat ${p.flat_number}`, p.playing_role && label(p.playing_role), label(p.status), p.age && `Age ${p.age}`].filter(Boolean).join("  |  "), textX, 49);
  if (p.team_name) doc.text(`Squad: ${p.team_name}${p.team_price ? ` for ${Number(p.team_price).toLocaleString("en-IN")}` : ""}`, textX, 55);

  const sections: [string, [string, unknown][]][] = [
    ["Player", [
      ["Registration ID", p.registration_id], ["Flat number", p.flat_number], ["Name on jersey", p.jersey_name],
      ["T-shirt size", p.tshirt_size], ["Playing role", label(p.playing_role)],
      ["Mobile", p.mobile], ["Email", p.email],
    ]],
    ["Registration fee", [
      ["Payment", PAYMENT[p.payment_status as string]], ["UPI reference", p.payment_utr],
      ["Amount", p.payment_amount ? `Rs ${Number(p.payment_amount).toLocaleString("en-IN")}` : null], ["Note", p.payment_note],
      ["Checked", p.payment_verified_at ? new Date(p.payment_verified_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : null],
    ]],
    ["Registration", [
      ["Status", label(p.status)], ["Status note", p.status_reason], ["Auction eligible", p.auction_eligible ? "Yes" : "No"],
      ["Auction status", label(p.auction_status)], ["Category", p.category_name], ["Source", label(p.source)],
      ["Registered", new Date(p.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })],
    ]],
  ];
  let y = 88;
  for (const [title, rows] of sections) {
    if (y > 260) { doc.addPage(); y = 20; }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(160, 116, 27);
    doc.text(title, 12, y);
    y += 6;
    doc.setFontSize(9.5);
    for (const [k, v] of rows) {
      if (v === null || v === undefined || v === "" || v === "—") continue;
      const lines = doc.splitTextToSize(String(v), W - 70);
      if (y + lines.length * 4.6 > 280) { doc.addPage(); y = 20; }
      doc.setFont("helvetica", "normal");
      doc.setTextColor(100, 110, 135);
      doc.text(k, 12, y);
      doc.setTextColor(20, 24, 40);
      doc.text(lines, 56, y);
      y += lines.length * 4.6 + 1.6;
    }
    y += 4;
  }
  await auditAs(ctx.userId, "player.profile_export", "player", p.id, { registration_id: p.registration_id });
  return fileResponse(finishPdf(doc), `${p.registration_id}-profile.pdf`, "pdf");
}
