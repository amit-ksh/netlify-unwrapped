import type { ColumnMapping } from "../../../shared/api";
import { cell, type CsvTable } from "./csv";
import { parseDateLoose, parseNumberLoose } from "../dates";
import type { MeasureKind, Parsed, Row } from "../types";

function has(t: CsvTable, h: string | undefined): h is string {
  return !!h && t.headers.includes(h);
}

/**
 * Bank narrations are noisy ("UPI-SWIGGY-swiggy@icici", "POS 4521XX AMAZON PAY"). Keep the merchant.
 */
export function cleanMerchant(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^(UPI|POS|NEFT|IMPS|RTGS|ACH|ECS|NACH|BIL|BILLPAY|CARD|DEBIT CARD|DC)[\s\-\/:]+/i, "");
  s = s.split(/\s*[-\/]\s*/).filter((part) => part && !/@/.test(part) && !/^\d[\dX*]{3,}$/i.test(part) && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(part)).join(" ");
  s = s.split(" ").filter((w) => !/^(PVT|PRIVATE|LTD|LIMITED|INDIA|IN)\.?$/i.test(w)).join(" ");
  if (!s) return raw.trim();
  return s.toLowerCase().split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ").slice(0, 120);
}

/** Apply an AI (or hand-edited) column mapping to the parsed CSV. */
export function applyMapping(t: CsvTable, m: ColumnMapping): Parsed {
  const dateH = has(t, m.date) ? m.date : undefined;
  const timeH = has(t, m.time) ? m.time : undefined;
  const labelH = has(t, m.label) ? m.label : undefined;
  const groupH = has(t, m.group) ? m.group : undefined;
  const measureH = has(t, m.measure?.column) ? m.measure!.column : undefined;
  const ratingH = has(t, m.rating?.column) ? m.rating!.column : undefined;
  const money = m.domain === "spending";

  const rows: Row[] = [];
  let skipped = 0;
  for (const rec of t.records) {
    const d = parseDateLoose(cell(rec, dateH), m.dateFormat, cell(rec, timeH));
    if (!d) { skipped++; continue; }
    let measure: number | undefined;
    if (measureH) {
      const raw = parseNumberLoose(cell(rec, measureH));
      if (Number.isFinite(raw)) {
        if (money) {
          const sign = m.amountSign ?? "abs";
          const spend = sign === "negative" ? (raw < 0 ? -raw : 0) : sign === "positive" ? (raw > 0 ? raw : 0) : Math.abs(raw);
          measure = spend > 0 ? Math.round(spend * 100) / 100 : undefined;
        } else {
          measure = Math.abs(raw);
        }
      }
      if (money && measure === undefined) { skipped++; continue; } // income / zero rows are not spending
    }
    let rating: number | undefined;
    if (ratingH) {
      const r = parseNumberLoose(cell(rec, ratingH));
      if (Number.isFinite(r) && r > 0) rating = Math.min(r, m.rating!.max);
    }
    rows.push({
      date: d.date,
      label: (money ? cleanMerchant(cell(rec, labelH)) : cell(rec, labelH)) || m.unit.singular,
      group: cell(rec, groupH) || undefined,
      measure, rating, hasTime: d.hasTime,
    });
  }

  let measureMeta: Parsed["measure"];
  if (measureH && m.measure) {
    const u = m.measure.unitLabel;
    const kind: MeasureKind = money || /[₹$€£¥]/.test(u) ? "money" : /^(min|mins|minutes?)$/i.test(u) ? "duration" : "plain";
    measureMeta = { name: m.measure.name, unitLabel: u, kind };
  }
  return {
    source: "csv", domain: m.domain, formatLabel: m.note || "Spreadsheet",
    unit: m.unit, groupName: groupH ? m.groupName ?? "groups" : undefined,
    measure: measureMeta, ratingMax: ratingH ? m.rating!.max : undefined,
    rows, skipped,
  };
}

/** Guess a mapping without AI (used only as a starting point if the API is unreachable). */
export function guessMapping(t: CsvTable): ColumnMapping | null {
  const find = (re: RegExp) => t.headers.find((h) => re.test(h));
  const date = find(/date|time|when|day/i);
  const label = find(/name|title|desc|narration|merchant|payee|details|subject|summary/i) ?? t.headers.find((h) => h !== date);
  if (!date || !label) return null;
  const amount = find(/amount|debit|withdraw|spent|cost|price|total/i);
  return {
    domain: amount ? "spending" : "other",
    unit: amount ? { singular: "transaction", plural: "transactions" } : { singular: "entry", plural: "entries" },
    date, label,
    measure: amount ? { column: amount, name: "spent", unitLabel: "" } : undefined,
    amountSign: "abs", dateFormat: "iso", confidence: 0.3, note: "A best guess from the column names. Please check it.",
  };
}
