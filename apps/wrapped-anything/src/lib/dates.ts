import type { ColumnMapping } from "../../shared/api";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** Integer day number (timezone and DST free) for a local calendar date. */
export function dayNum(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
export function isoOfDayNum(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
export function dayNumOfIso(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}
/** Monday = 0 ... Sunday = 6 */
export function weekdayMon0(d: Date): number {
  return (d.getDay() + 6) % 7;
}

function validYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return false;
  const t = new Date(y, m - 1, d);
  return t.getMonth() === m - 1 && t.getDate() === d;
}

export interface LooseDate { date: Date; hasTime: boolean }

/** Parse a time string like "9:05", "21:30:10", "9:05 PM" into h/m/s. */
export function parseTimeOfDay(s: string): { h: number; m: number; s: number } | null {
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([AaPp])?\.?[Mm]?\.?/.exec(s);
  if (!t) return null;
  let h = Number(t[1]);
  const m = Number(t[2]);
  const sec = t[3] ? Number(t[3]) : 0;
  const ap = t[4]?.toLowerCase();
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  if (h > 23 || m > 59 || sec > 59) return null;
  return { h, m, s: sec };
}

/**
 * Forgiving date parser. `fmt` decides how all-numeric dates are read (dd/mm vs mm/dd).
 * Month names ("14 Mar 2026", "Mar 14, 2026") always work. A time anywhere in the string is kept.
 */
export function parseDateLoose(input: string | undefined, fmt: ColumnMapping["dateFormat"] = "iso", timeStr?: string): LooseDate | null {
  if (input == null) return null;
  let str = input.trim();
  if (!str) return null;

  if (fmt === "unix") {
    const n = Number(str);
    if (!Number.isFinite(n) || n <= 0) return null;
    return { date: new Date(n > 1e11 ? n : n * 1000), hasTime: true };
  }

  // ISO with an explicit zone: let the engine convert it to local time.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(str)) {
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : { date: d, hasTime: true };
  }

  let time = parseTimeOfDay(str);
  if (time) str = str.replace(/\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*([AaPp]\.?[Mm]\.?)?/, " ");
  str = str.replace(/T/g, " ").replace(/\b(UTC|GMT|IST)\b/gi, " ");

  let y: number | undefined, mo: number | undefined, d: number | undefined;
  const tokens = str.split(/[\s,/.\-]+/).filter(Boolean);
  const monthIdx = tokens.findIndex((t) => /^[A-Za-z]{3,}$/.test(t) && MONTHS.includes(t.slice(0, 3).toLowerCase()));
  if (monthIdx >= 0) {
    mo = MONTHS.indexOf(tokens[monthIdx]!.slice(0, 3).toLowerCase()) + 1;
    const nums = tokens.filter((_, i) => i !== monthIdx).map((t) => t.replace(/(st|nd|rd|th)$/i, "")).filter((t) => /^\d+$/.test(t));
    const yTok = nums.find((t) => t.length === 4) ?? (nums.length === 2 ? nums[1] : undefined);
    const dTok = nums.find((t) => t !== yTok) ?? undefined;
    if (!yTok || !dTok) return null;
    y = Number(yTok);
    if (y < 100) y += 2000;
    d = Number(dTok);
  } else {
    const nums = tokens.filter((t) => /^\d+$/.test(t));
    if (nums.length < 3) return null;
    const [a, b, c] = nums as [string, string, string];
    const fix = (v: string) => (v.length <= 2 ? 2000 + Number(v) : Number(v));
    if (a.length === 4 || fmt === "ymd" || fmt === "iso") {
      if (a.length === 4) { y = Number(a); mo = Number(b); d = Number(c); }
      else if (c.length === 4) { d = Number(a); mo = Number(b); y = Number(c); } // dd-mm-yyyy despite "iso"
      else { y = fix(a); mo = Number(b); d = Number(c); }
    } else if (fmt === "dmy") {
      d = Number(a); mo = Number(b); y = fix(c);
    } else {
      mo = Number(a); d = Number(b); y = fix(c);
    }
    // Be forgiving when the format guess was wrong but the numbers say otherwise.
    if (mo! > 12 && d! <= 12) [mo, d] = [d, mo];
  }
  if (y == null || mo == null || d == null || !validYmd(y, mo, d)) return null;

  if (!time && timeStr) time = parseTimeOfDay(timeStr);
  if (time && time.h === 0 && time.m === 0 && time.s === 0) time = null;
  const date = new Date(y, mo - 1, d, time?.h ?? 12, time?.m ?? 0, time?.s ?? 0);
  return { date, hasTime: !!time };
}

/**
 * Parse money/number text: "1,234.50", "₹ 12,00,000.00", "(45.00)", "-45", "1.234,50", "45 Dr".
 * Returns NaN when no number is found.
 */
export function parseNumberLoose(input: string | undefined): number {
  if (input == null) return NaN;
  let s = String(input).trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/(^|\s)(dr|debit)\.?$/i.test(s)) neg = true;
  s = s.replace(/[^\d.,\-+]/g, "");
  if (s.startsWith("-")) neg = !neg ? true : neg;
  s = s.replace(/[+-]/g, "");
  if (!s) return NaN;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // The later separator is the decimal one.
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const after = s.length - lastComma - 1;
    const commas = (s.match(/,/g) ?? []).length;
    s = commas === 1 && after !== 3 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}
