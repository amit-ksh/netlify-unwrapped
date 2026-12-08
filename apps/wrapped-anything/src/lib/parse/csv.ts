import Papa from "papaparse";

export interface CsvTable {
  headers: string[];
  records: Record<string, string>[];
}

/** Parse CSV text with a header row. Tolerates a BOM, blank lines and ragged rows. */
export function parseCsv(text: string): CsvTable {
  const res = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const headers = (res.meta.fields ?? []).filter((h) => h !== "");
  const records = res.data.filter((r) => r && typeof r === "object");
  return { headers, records };
}

/** Case-insensitive header lookup: returns the real header for the first matching name. */
export function findHeader(headers: string[], ...names: string[]): string | undefined {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const n of names) {
    const i = lower.indexOf(n.toLowerCase());
    if (i >= 0) return headers[i];
  }
  return undefined;
}

export function hasHeaders(headers: string[], ...names: string[]): boolean {
  return names.every((n) => findHeader(headers, n) !== undefined);
}

export function cell(rec: Record<string, string>, header: string | undefined): string {
  if (!header) return "";
  const v = rec[header];
  return typeof v === "string" ? v.trim() : "";
}
