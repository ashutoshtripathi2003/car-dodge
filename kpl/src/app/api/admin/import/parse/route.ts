import ExcelJS from "exceljs";
import Papa from "papaparse";
import { assertPermission, ForbiddenError } from "@/lib/auth";

export const dynamic = "force-dynamic";
const MAX_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit, so a backup host behaves the same
const MAX_ROWS = 2000;

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text;
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("hyperlink" in v) return String(v.text ?? v.hyperlink);
    return "";
  }
  return String(v);
}

/** Parse an uploaded CSV or Excel file into a header row and string rows. Nothing is saved. */
export async function POST(req: Request) {
  try {
    await assertPermission(["review_players", "manage_pool"]);
  } catch (e) {
    return Response.json({ error: e instanceof ForbiddenError ? e.message : "Forbidden" }, { status: 403 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a file to import." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Files must be smaller than 4 MB." }, { status: 400 });
  const name = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());

  let table: string[][] = [];
  try {
    if (name.endsWith(".csv") || file.type === "text/csv") {
      const parsed = Papa.parse<string[]>(buf.toString("utf8").replace(/^﻿/, ""), { skipEmptyLines: "greedy" });
      table = parsed.data.map((r) => r.map((c) => String(c ?? "").trim()));
    } else if (name.endsWith(".xlsx")) {
      // Reject anything that isn't a zip container before handing it to the parser.
      if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error("not xlsx");
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error("empty");
      ws.eachRow({ includeEmpty: false }, (row) => {
        const values = (row.values as ExcelJS.CellValue[]).slice(1);
        table.push(values.map((v) => cellText(v).trim()));
      });
    } else {
      return Response.json({ error: "Upload a .xlsx or .csv file." }, { status: 400 });
    }
  } catch {
    return Response.json({ error: "The file could not be read. Save it as .xlsx or .csv and try again." }, { status: 400 });
  }
  table = table.filter((r) => r.some((c) => c));
  if (table.length < 2) return Response.json({ error: "The file needs a header row and at least one data row." }, { status: 400 });
  const [headers, ...rows] = table;
  if (rows.length > MAX_ROWS) return Response.json({ error: `Import at most ${MAX_ROWS} rows at a time.` }, { status: 400 });
  // Bank statements often start with a few title lines, so keep every column any row has.
  const width = Math.min(100, Math.max(...table.map((r) => r.length)));
  return Response.json({
    fileName: file.name.slice(0, 200),
    headers: Array.from({ length: width }, (_, i) => headers[i] || `Column ${i + 1}`),
    rows: rows.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").slice(0, 2000))),
  });
}
