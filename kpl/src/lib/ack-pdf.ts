"use client";
// Registration acknowledgement slip, generated in the browser from the
// applicant's own submission so no private data needs to be re-fetched.
import { label } from "@/lib/labels";

export interface AckData {
  registration_id: string;
  full_name: string;
  submitted_at: string;
  playing_role?: string;
  batting_style?: string;
  bowling_style?: string;
  mobile?: string;
  city?: string;
  status?: string;
  tournament: string;
}

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));

export async function downloadAcknowledgement(d: AckData) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;

  doc.setFillColor(4, 6, 12);
  doc.rect(0, 0, W, 52, "F");
  doc.setFillColor(212, 165, 55);
  doc.rect(0, 52, W, 1.6, "F");
  doc.setTextColor(243, 210, 122);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  doc.text(d.tournament, 18, 24);
  doc.setTextColor(199, 206, 224);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.text("Player registration acknowledgement", 18, 34);

  doc.setTextColor(20, 24, 40);
  doc.setFontSize(11);
  doc.text("Registration ID", 18, 72);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  doc.text(d.registration_id, 18, 86);

  const rows: [string, string | undefined][] = [
    ["Player name", d.full_name],
    ["Submitted on", fmt(d.submitted_at)],
    ["Playing role", d.playing_role && label(d.playing_role)],
    ["Batting style", d.batting_style && label(d.batting_style)],
    ["Bowling style", d.bowling_style && label(d.bowling_style)],
    ["Mobile", d.mobile && `+91 ${d.mobile.slice(0, 5)} ${d.mobile.slice(5)}`],
    ["City", d.city],
    ["Current status", d.status ? label(d.status) : "Submitted"],
  ];
  let y = 104;
  doc.setFontSize(11);
  for (const [k, v] of rows) {
    if (!v) continue;
    doc.setDrawColor(220, 224, 235);
    doc.line(18, y + 3.5, W - 18, y + 3.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 110, 135);
    doc.text(k, 18, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20, 24, 40);
    doc.text(String(v), 75, y);
    y += 11;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(80, 90, 115);
  const note = doc.splitTextToSize(
    "Keep this Registration ID safe. You will need it, with your mobile number and date of birth, to check your registration status online. " +
      "Submitting a registration does not guarantee selection: the organising committee reviews every application before the player auction.",
    W - 36,
  );
  doc.text(note, 18, y + 8);
  doc.setFontSize(9);
  doc.setTextColor(140, 148, 170);
  doc.text(`Generated ${fmt(new Date().toISOString())}`, 18, 285);

  doc.save(`${d.registration_id}-acknowledgement.pdf`);
}
