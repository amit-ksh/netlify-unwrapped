import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detectAndParse } from "./parse/detect";
import { applyMapping } from "./parse/mapped";
import { computeStats, defaultYear, yearsOf } from "./stats";
import type { ColumnMapping } from "../../shared/api";

const read = (n: string) => readFileSync(new URL(`../../public/samples/${n}`, import.meta.url), "utf8");

describe("sample files", () => {
  const cases: [string, string, string][] = [
    ["goodreads.csv", "goodreads", "books"],
    ["letterboxd-diary.csv", "letterboxd", "movies"],
    ["strava-activities.csv", "strava", "fitness"],
    ["spotify-streaming-history.json", "spotify", "music"],
    ["calendar.ics", "ics", "meetings"],
  ];
  for (const [file, source, domain] of cases) {
    it(`${file} parses and yields valid 2026 stats`, () => {
      const d = detectAndParse([{ name: file, text: read(file) }]);
      expect(d.kind).toBe("parsed");
      if (d.kind !== "parsed") return;
      expect(d.parsed.source).toBe(source);
      const y = defaultYear(yearsOf(d.parsed.rows));
      expect(y).toBe(2026);
      const s = computeStats(d.parsed, d.parsed.rows, 2026);
      expect(s.domain).toBe(domain);
      expect(s.count).toBeGreaterThan(40);
      expect(s.longestGap.days).toBeGreaterThan(5);
    });
  }
  it("bank-statement.csv needs mapping, then yields spending stats", () => {
    const d = detectAndParse([{ name: "bank-statement.csv", text: read("bank-statement.csv") }]);
    expect(d.kind).toBe("needs-mapping");
    if (d.kind !== "needs-mapping") return;
    const m: ColumnMapping = {
      domain: "spending", unit: { singular: "purchase", plural: "purchases" }, date: "Txn Date", label: "Narration",
      measure: { column: "Withdrawal Amt.", name: "spent", unitLabel: "₹" }, amountSign: "positive", dateFormat: "dmy", confidence: 1, note: "",
    };
    const p = applyMapping(d.table, m);
    const s = computeStats(p, p.rows, 2026);
    expect(s.count).toBeGreaterThan(200);
    expect(s.measure!.total).toBeGreaterThan(100000);
  });
});
