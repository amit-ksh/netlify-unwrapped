import { describe, expect, it } from "vitest";
import { computeStats, defaultYear, yearsOf } from "./stats";
import type { Row, SourceMeta } from "./types";
import { DeckStats } from "../../shared/api";

const meta: SourceMeta = {
  source: "goodreads", domain: "books", formatLabel: "Goodreads",
  unit: { singular: "book", plural: "books" }, groupName: "authors",
  measure: { name: "pages", unitLabel: "pages", kind: "plain" }, ratingMax: 5,
};
const row = (iso: string, label: string, extra: Partial<Row> = {}): Row => ({ date: new Date(`${iso}T12:00:00`), label, hasTime: false, ...extra });

const rows: Row[] = [
  row("2026-01-01", "A", { group: "Ann", measure: 100, rating: 5 }),
  row("2026-01-02", "B", { group: "Ann", measure: 300, rating: 3 }),
  row("2026-01-03", "C", { group: "Bob", measure: 200 }),
  row("2026-01-03", "D", { group: "Bob", measure: 50, rating: 4 }),
  row("2026-01-20", "E", { group: "Cy", measure: 400 }),
  row("2025-12-31", "Old", { group: "Zed", measure: 10 }),
];

describe("computeStats", () => {
  const s = computeStats(meta, rows, 2026);
  it("matches the contract", () => {
    expect(DeckStats.safeParse(s).success).toBe(true);
  });
  it("counts, months, weekdays", () => {
    expect(s.count).toBe(5);
    expect(s.activeDays).toBe(4);
    expect(s.monthly[0]).toBe(5);
    expect(s.weekday).toHaveLength(7);
    expect(s.weekday.reduce((a, b) => a + b)).toBe(5);
    expect(s.weekday[3]).toBe(1); // 1 Jan 2026 is a Thursday
    expect(s.hours).toBeUndefined();
  });
  it("finds streak, gap and busiest day", () => {
    expect(s.longestStreak).toEqual({ days: 3, start: "2026-01-01", end: "2026-01-03" });
    expect(s.longestGap).toEqual({ days: 16, start: "2026-01-04", end: "2026-01-19" });
    expect(s.busiestDay).toMatchObject({ date: "2026-01-03", count: 2 });
  });
  it("sums the measure and ranks groups", () => {
    expect(s.measure).toMatchObject({ total: 1050, max: 400 });
    expect(s.topName).toBe("authors");
    expect(s.top[0]).toMatchObject({ label: "Ann", count: 2, measure: 400 });
    expect(s.top[1]).toMatchObject({ label: "Bob", count: 2 });
  });
  it("adds highlights, rating and extras", () => {
    expect(s.highlights.map((h) => h.kind)).toEqual(["first", "last", "longest", "highestRated", "lowestRated"]);
    expect(s.rating).toEqual({ avg: 4, count: 3, max: 5 });
    expect(s.extras.length).toBeGreaterThanOrEqual(3);
    expect(s.extras.length).toBeLessThanOrEqual(8);
    expect(s.extras.find((e) => e.key === "weekendShare")?.format).toBe("percent");
  });
  it("adds hours and night share when rows have times", () => {
    const timed = [0, 1, 2, 3].map((i) => ({ ...row(`2026-02-0${i + 1}`, `T${i}`), date: new Date(2026, 1, i + 1, i < 2 ? 23 : 9, 0), hasTime: true }));
    const t = computeStats({ ...meta, measure: undefined }, timed, 2026);
    expect(t.hours![23]).toBe(2);
    expect(t.extras.find((e) => e.key === "nightShare")?.value).toBe(0.5);
    expect(t.measure).toBeUndefined();
  });
  it("throws for a year without rows", () => {
    expect(() => computeStats(meta, rows, 2031)).toThrow();
  });
});

describe("years", () => {
  it("lists years newest first and prefers 2026", () => {
    const y = yearsOf(rows);
    expect(y.map((x) => x.year)).toEqual([2026, 2025]);
    expect(defaultYear(y)).toBe(2026);
    expect(defaultYear([{ year: 2024, count: 3 }])).toBe(2024);
    expect(defaultYear([])).toBeNull();
  });
});
