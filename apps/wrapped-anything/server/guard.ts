import type { DeckStats } from "../shared/api.ts";

const TOKEN = /\d+(?:,\d{3})*(?:\.\d+)?/g;
const norm = (n: number) => Number(n.toFixed(2));

function addVariants(set: Set<number>, n: number) {
  if (!Number.isFinite(n)) return;
  const a = Math.abs(n);
  for (const v of [a, Math.round(a), Math.round(a * 10) / 10, Math.floor(a)]) set.add(norm(v));
  if (a > 0 && a <= 1) {
    set.add(Math.round(a * 100));
    set.add(norm(Math.round(a * 1000) / 10));
  }
  if (a >= 1000) {
    for (const d of [1000, 100_000, 1_000_000]) {
      set.add(Math.round(a / d));
      set.add(norm(Math.round((a / d) * 10) / 10));
    }
  }
}

function addShare(set: Set<number>, parts: number[]) {
  const total = parts.reduce((s, v) => s + v, 0);
  if (total <= 0) return;
  for (const p of parts) addVariants(set, p / total);
}

function walk(set: Set<number>, value: unknown) {
  if (typeof value === "number") addVariants(set, value);
  else if (typeof value === "string") {
    for (const m of value.match(TOKEN) ?? []) addVariants(set, Number.parseFloat(m.replace(/,/g, "")));
  } else if (Array.isArray(value)) value.forEach((v) => walk(set, v));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => walk(set, v));
}

/** Every number a story sentence may legitimately mention for these stats. */
export function allowedNumbers(...all: DeckStats[]): Set<number> {
  const set = new Set<number>();
  for (const s of all) {
    walk(set, s);
    for (const arr of [s.monthly, s.weekday, s.hours]) if (arr) addShare(set, arr);
    addVariants(set, s.count / 12);
    addVariants(set, s.count / s.activeDays);
    if (s.measure) {
      addVariants(set, s.measure.total / s.count);
      addVariants(set, s.measure.total / 12);
      for (const d of [60, 3600, 1440]) {
        addVariants(set, s.measure.total / d);
        if (s.measure.max !== undefined) addVariants(set, s.measure.max / d);
      }
    }
    for (const e of s.extras) if (typeof e.value === "number") for (const d of [60, 3600]) addVariants(set, e.value / d);
    for (const span of [s.longestStreak, s.longestGap]) addVariants(set, span.days / 7);
    if (s.hours) {
      const peak = s.hours.indexOf(Math.max(...s.hours));
      set.add(peak);
      set.add(peak % 12 || 12);
    }
    for (const arr of [s.monthly, s.weekday]) if (arr.length) set.add(arr.indexOf(Math.max(...arr)) + 1);
    // Rating on a different scale (e.g. out of 5 from a 10 scale) is not invented: allow max.
    if (s.rating) addVariants(set, s.rating.max);
  }
  return set;
}

export function hasUnknownNumber(text: string, allowed: Set<number>): boolean {
  for (const m of text.match(TOKEN) ?? []) {
    const n = Number.parseFloat(m.replace(/,/g, ""));
    if (!allowed.has(norm(n))) return true;
  }
  return false;
}

/** Remove every sentence that contains a number not in the allowed set. */
export function stripUnknownNumbers(text: string, allowed: Set<number>): string {
  // Split only at real sentence ends: punctuation, then space, then a capital/digit/quote.
  // Decimals ("4.1") and initials ("Ursula K. Le Guin") are not sentence ends.
  const sentences = text.split(/(?<=[.!?])(?<!(?:^|[\s(])[A-Z]\.)\s+(?=["'(]?[A-Z0-9])/);
  return sentences.map((s) => s.trim()).filter((s) => s && !hasUnknownNumber(s, allowed)).join(" ");
}
