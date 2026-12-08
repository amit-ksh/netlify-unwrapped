import type { DeckStats } from "../../shared/api";
import { MONTH_NAMES } from "./dates";

export type Extra = DeckStats["extras"][number];

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");

export function fmtDec(n: number, digits = 1): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function fmtDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h >= 48) return `${fmtInt(h)} hrs`;
  return r ? `${h}h ${r}m` : `${h}h`;
}

const isSymbol = (u: string) => u.length > 0 && u.length <= 3 && !/[a-z0-9]/i.test(u);

export function fmtMoney(n: number, unitLabel: string): string {
  const sym = isSymbol(unitLabel) ? unitLabel : "";
  const v = Math.abs(n) >= 100 ? fmtInt(n) : fmtDec(n, 2);
  return sym ? `${sym}${v}` : `${v}${unitLabel ? " " + unitLabel : ""}`;
}

export const fmtPercent = (v: number) => `${Math.round(v * 100)}%`;

/** Render an "extras" entry for display. */
export function fmtExtra(e: Extra, stats: DeckStats): string {
  if (typeof e.value === "string") return e.value;
  switch (e.format) {
    case "percent": return fmtPercent(e.value);
    case "duration": return fmtDuration(e.value);
    case "money": return fmtMoney(e.value, stats.measure?.unitLabel ?? "");
    case "text": return String(e.value);
    default: return fmtDec(e.value, 1);
  }
}

/** The measure total as a short human string, e.g. "12,408 pages" or "₹58,200". */
export function fmtMeasureTotal(stats: DeckStats): string {
  const m = stats.measure;
  return m ? fmtMeasure(m.total, m) : "";
}

export function fmtMeasure(value: number, m?: { unitLabel: string }): string {
  if (!m) return fmtDec(value);
  if (isSymbol(m.unitLabel)) return fmtMoney(value, m.unitLabel);
  if (/^(min|mins|minutes?)$/i.test(m.unitLabel)) return fmtDuration(value);
  return `${fmtDec(value, value >= 100 ? 0 : 1)} ${m.unitLabel}`.trim();
}

export function fmtIso(iso: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(opts.year ? { year: "numeric" } : {}), ...(opts.weekday ? { weekday: "long" } : {}) });
}

export const monthShort = (i: number) => MONTH_NAMES[i]!.slice(0, 3);
export const monthInitial = (i: number) => MONTH_NAMES[i]!.slice(0, 1);

export function plural(n: number, s: string, p: string): string {
  return n === 1 ? s : p;
}

export function pageTitle(parts: string[]): string {
  return [...parts, "Wrapped Anything"].join(" · ");
}
