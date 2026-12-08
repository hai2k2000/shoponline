import { inflateRawSync } from "node:zlib";

/**
 * Minimal spreadsheet readers for product import. No third-party dependency:
 * .xlsx is a zip of XML parts, so we read the zip central directory, inflate the
 * parts we need and pull cell values out of the sheet XML.
 */

export const MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024;
const MAX_PART_BYTES = 40 * 1024 * 1024;

export class SpreadsheetError extends Error {}

export function readSpreadsheet(fileName: string, data: Buffer): string[][] {
  if (data.length > MAX_SPREADSHEET_BYTES) throw new SpreadsheetError("File vượt quá 5MB.");
  const isZip = data.length > 4 && data.readUInt32LE(0) === 0x04034b50;
  if (isZip) return readXlsx(data);
  if (/\.xlsx?$/i.test(fileName)) throw new SpreadsheetError("File Excel không hợp lệ. Hãy lưu lại dạng .xlsx hoặc .csv.");
  return parseCsv(data.toString("utf8"));
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const delimiter = [",", ";", "\t"].map((d) => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

type ZipEntry = { method: number; compressedSize: number; size: number; offset: number };

function zipEntries(buf: Buffer) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new SpreadsheetError("File Excel bị hỏng (không đọc được nội dung nén).");
  const count = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) throw new SpreadsheetError("File Excel bị hỏng.");
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const name = buf.toString("utf8", pos + 46, pos + 46 + nameLen);
    entries.set(name, { method: buf.readUInt16LE(pos + 10), compressedSize: buf.readUInt32LE(pos + 20), size: buf.readUInt32LE(pos + 24), offset: buf.readUInt32LE(pos + 42) });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function zipPart(buf: Buffer, entries: Map<string, ZipEntry>, name: string): string | null {
  const entry = entries.get(name);
  if (!entry) return null;
  const local = entry.offset;
  if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new SpreadsheetError("File Excel bị hỏng.");
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const raw = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return raw.toString("utf8");
  if (entry.method !== 8) throw new SpreadsheetError("File Excel dùng kiểu nén không hỗ trợ.");
  try {
    return inflateRawSync(raw, { maxOutputLength: MAX_PART_BYTES }).toString("utf8");
  } catch {
    throw new SpreadsheetError("File Excel quá lớn hoặc bị hỏng.");
  }
}

function decodeXml(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) => {
    const lower = code.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    const num = lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
    return Number.isFinite(num) && num <= 0x10ffff ? String.fromCodePoint(num) : "";
  });
}

function textRuns(xml: string) {
  let out = "";
  for (const match of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decodeXml(match[1]);
  return out;
}

function columnIndex(ref: string) {
  const letters = ref.replace(/[^A-Z]/gi, "").toUpperCase();
  let index = 0;
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
  return index - 1;
}

export function readXlsx(buf: Buffer): string[][] {
  const entries = zipEntries(buf);
  const shared: string[] = [];
  const sharedXml = zipPart(buf, entries, "xl/sharedStrings.xml");
  if (sharedXml) for (const match of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textRuns(match[1]));

  let sheetPath = "xl/worksheets/sheet1.xml";
  const workbook = zipPart(buf, entries, "xl/workbook.xml");
  const rels = zipPart(buf, entries, "xl/_rels/workbook.xml.rels");
  const firstSheetRel = workbook?.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  if (firstSheetRel && rels) {
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(`Id="${firstSheetRel}"`));
    const target = rel?.match(/Target="([^"]+)"/)?.[1];
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = zipPart(buf, entries, sheetPath);
  if (!sheet) throw new SpreadsheetError("Không tìm thấy trang tính trong file Excel.");

  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    let next = 0;
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] || "";
      const ref = attrs.match(/\br="([A-Z]+)\d+"/i)?.[1];
      const col = ref ? columnIndex(ref) : next;
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] || "n";
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = "";
      if (type === "s") value = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textRuns(body);
      else if (type === "b") value = raw === "1" ? "TRUE" : "FALSE";
      else value = raw !== undefined ? decodeXml(raw) : "";
      if (col > 1000) throw new SpreadsheetError("File có quá nhiều cột.");
      while (row.length < col) row.push("");
      row[col] = value;
      next = col + 1;
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
