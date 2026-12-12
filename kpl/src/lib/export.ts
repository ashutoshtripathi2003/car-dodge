import "server-only";
// Spreadsheet / PDF builders shared by player and auction exports.
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export interface Column<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  width?: number;
  money?: boolean;
}

const csvCell = (v: unknown) => {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv<T>(rows: T[], cols: Column<T>[]) {
  const lines = [cols.map((c) => csvCell(c.header)).join(","), ...rows.map((r) => cols.map((c) => csvCell(c.value(r))).join(","))];
  return "﻿" + lines.join("\r\n");
}

export async function toXlsx<T>(sheets: { name: string; rows: T[]; cols: Column<T>[] }[], title: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "KPL 2027 Control Centre";
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = s.cols.map((c) => ({ header: c.header, key: c.header, width: c.width ?? Math.max(12, c.header.length + 4) }));
    for (const r of s.rows) {
      ws.addRow(
        Object.fromEntries(
          s.cols.map((c) => {
            const v = c.value(r);
            // Keep text that looks like a formula as plain text.
            return [c.header, typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : (v ?? "")];
          }),
        ),
      );
    }
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1330" } };
    head.alignment = { vertical: "middle" };
    head.height = 22;
    s.cols.forEach((c, i) => {
      if (c.money) ws.getColumn(i + 1).numFmt = "#,##0";
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.cols.length } };
  }
  wb.title = title;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function brandedPdf(title: string, subtitle: string, orientation: "portrait" | "landscape" = "landscape") {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(4, 6, 12);
  doc.rect(0, 0, W, 26, "F");
  doc.setFillColor(212, 165, 55);
  doc.rect(0, 26, W, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(243, 210, 122);
  doc.text(title, 12, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(199, 206, 224);
  doc.text(subtitle, 12, 20);
  return doc;
}

export function pdfTable<T>(doc: jsPDF, rows: T[], cols: Column<T>[], startY = 32, title?: string) {
  let y = startY;
  if (title) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(20, 24, 40);
    doc.text(title, 12, y);
    y += 3;
  }
  autoTable(doc, {
    startY: y,
    head: [cols.map((c) => c.header)],
    body: rows.map((r) => cols.map((c) => {
      const v = c.value(r);
      return v === null || v === undefined ? "" : c.money && typeof v === "number" ? v.toLocaleString("en-IN") : String(v);
    })),
    styles: { fontSize: 8, cellPadding: 1.6, textColor: [20, 24, 40] },
    headStyles: { fillColor: [10, 19, 48], textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 246, 250] },
    margin: { left: 12, right: 12 },
    columnStyles: Object.fromEntries(cols.map((c, i) => [i, c.money ? { halign: "right" as const } : {}])),
  });
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

export function finishPdf(doc: jsPDF) {
  const pages = doc.getNumberOfPages();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const stamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date());
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(130, 138, 160);
    doc.text(`KPL 2027  |  Confidential  |  Generated ${stamp}`, 12, H - 6);
    doc.text(`Page ${i} of ${pages}`, W - 12, H - 6, { align: "right" });
  }
  return Buffer.from(doc.output("arraybuffer"));
}

export function fileResponse(body: Buffer | string, filename: string, type: "xlsx" | "csv" | "pdf") {
  const mime = {
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv; charset=utf-8",
    pdf: "application/pdf",
  }[type];
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const stamp = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/** jsPDF's built-in fonts only cover Latin-1, so write the rupee sign as "Rs". */
export function pdfCurrency(symbol: string) {
  if (symbol === "₹") return "Rs ";
  return /^[\x20-\xff]+$/.test(symbol) ? symbol : "";
}
