import { describe, expect, it } from "vitest";
import { DeckStats, type ConnectResponse } from "../../../shared/api";
import { computeStats, defaultYear, totalOf, yearsOf } from "../stats";
import { parseConnect } from "./connect";

const base = { cached: false, partial: false, extras: [] as ConnectResponse["extras"] };

const github: ConnectResponse = {
  ...base, provider: "github", username: "octocat", displayName: "Mona Lisa", domain: "code",
  unit: { singular: "contribution", plural: "contributions" }, groupName: "repos", measure: { name: "commits", unitLabel: "commits" },
  extras: [{ key: "prsMerged", label: "pull requests merged", value: 12, format: "number" }, { key: "weekendShare", label: "from the API", value: 0.5, format: "percent" }, { key: "bad key", label: "x", value: 1, format: "number" }],
  note: "Public contributions only",
  rows: [
    { d: "2026-01-05", l: "me/app", g: "me/app", m: 5 },
    { d: "2026-01-05", l: "me/lib", g: "me/lib", m: 2 },
    { d: "2026-01-06", l: "me/app", g: "me/app", m: 3 },
    { d: "2026-01-20", l: "me/app", g: "me/app", m: 10 },
    { d: "2025-12-31", l: "me/old", g: "me/old", m: 4 },
  ],
};

describe("github connect", () => {
  const parsed = parseConnect(github, 2026);
  it("maps rows and drops other years", () => {
    expect(parsed.source).toBe("github");
    expect(parsed.domain).toBe("code");
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.skipped).toBe(1);
    expect(parsed.rows[0]).toMatchObject({ label: "me/app", group: "me/app", measure: 5, hasTime: false });
    expect(parsed.connect).toMatchObject({ provider: "github", username: "octocat", displayName: "Mona Lisa", year: 2026, note: "Public contributions only" });
  });
  it("counts contributions, not rows", () => {
    expect(totalOf(parsed, parsed.rows)).toBe(20);
    expect(yearsOf(parsed.rows, parsed)).toEqual([{ year: 2026, count: 20 }]);
    expect(defaultYear(yearsOf(parsed.rows, parsed))).toBe(2026);
    const s = computeStats(parsed, parsed.rows, 2026);
    expect(DeckStats.safeParse(s).success).toBe(true);
    expect(s.source).toBe("github");
    expect(s.count).toBe(20);
    expect(s.activeDays).toBe(3);
    expect(s.monthly[0]).toBe(20);
    expect(s.measure).toMatchObject({ name: "commits", unitLabel: "commits", total: 20, max: 10 });
    expect(s.topName).toBe("repos");
    expect(s.top[0]).toEqual({ label: "me/app", count: 18, measure: 18 });
    expect(s.busiestDay).toMatchObject({ date: "2026-01-20", count: 10 });
    expect(s.longestStreak.days).toBe(2);
    expect(s.hours).toBeUndefined();
  });
  it("puts connected facts first, with unique valid keys", () => {
    const s = computeStats(parsed, parsed.rows, 2026);
    expect(s.extras[0]).toMatchObject({ key: "prsMerged", value: 12 });
    expect(s.extras.filter((e) => e.key === "weekendShare")).toHaveLength(1);
    expect(s.extras.find((e) => e.key === "weekendShare")?.label).toBe("from the API");
    expect(s.extras.some((e) => e.key === "bad key")).toBe(false);
    expect(s.extras.length).toBeLessThanOrEqual(8);
  });
});

describe("last.fm connect", () => {
  const res: ConnectResponse = {
    ...base, provider: "lastfm", username: "rj", domain: "music", unit: { singular: "scrobble", plural: "scrobbles" }, groupName: "artists",
    rows: [
      { d: "2026-03-04T21:15:00Z", l: "Kerala", g: "Bonobo", t: true },
      { d: "2026-03-04T22:40:00Z", l: "Cirrus", g: "Bonobo", t: true },
      { d: "2026-03-05T09:05:00Z", l: "Esja", g: "Hania Rani", t: true },
      { d: "2026-03-05T10:05:00Z", l: "Eden", g: "Hania Rani", t: true },
    ],
  };
  const parsed = parseConnect(res, 2026);
  it("keeps real times and counts rows", () => {
    expect(parsed.rows.every((r) => r.hasTime)).toBe(true);
    expect(parsed.countByMeasure).toBeUndefined();
    const s = computeStats(parsed, parsed.rows, 2026);
    expect(DeckStats.safeParse(s).success).toBe(true);
    expect(s.source).toBe("lastfm");
    expect(s.count).toBe(4);
    expect(s.activeDays).toBe(2);
    expect(s.hours?.reduce((a, b) => a + b)).toBe(4);
    expect(s.measure).toBeUndefined();
    expect(s.topName).toBe("artists");
    expect(s.top[0]!.count).toBe(2);
  });
});

describe("chess connect", () => {
  const res: ConnectResponse = {
    ...base, provider: "chess", username: "hikaru", domain: "games", unit: { singular: "game", plural: "games" }, groupName: "openings",
    extras: [{ key: "winRate", label: "of games won", value: 0.5, format: "percent" }, { key: "peakRating", label: "peak rating", value: 1642, format: "number" }],
    partial: true, note: "Showing your most recent games",
    rows: [
      { d: "2026-06-01T20:00:00Z", l: "vs a", g: "Sicilian Defense", t: true },
      { d: "2026-06-02T20:00:00Z", l: "vs b", g: "Sicilian Defense", t: true },
      { d: "2026-06-03T20:00:00Z", l: "vs c", g: "Italian Game", t: true },
    ],
  };
  const parsed = parseConnect(res, 2026);
  it("builds a games deck with extras", () => {
    expect(parsed.connect?.partial).toBe(true);
    const s = computeStats(parsed, parsed.rows, 2026);
    expect(DeckStats.safeParse(s).success).toBe(true);
    expect(s.domain).toBe("games");
    expect(s.source).toBe("chess");
    expect(s.count).toBe(3);
    expect(s.longestStreak.days).toBe(3);
    expect(s.top[0]).toMatchObject({ label: "Sicilian Defense", count: 2 });
    expect(s.extras.slice(0, 2).map((e) => e.key)).toEqual(["winRate", "peakRating"]);
  });
  it("skips rows with unreadable dates", () => {
    const p = parseConnect({ ...res, rows: [{ d: "nope", l: "x" }, ...res.rows] }, 2026);
    expect(p.rows).toHaveLength(3);
    expect(p.skipped).toBe(1);
  });
});

describe("github without a token", () => {
  const res: ConnectResponse = {
    ...base, provider: "github", username: "octocat", domain: "code", partial: true, note: "Public contribution calendar only",
    unit: { singular: "active day", plural: "active days" }, measure: { name: "contributions", unitLabel: "contributions" },
    rows: [
      { d: "2026-02-01", l: "contributions", m: 4 }, { d: "2026-02-02", l: "contributions", m: 9 }, { d: "2026-02-04", l: "contributions", m: 1 },
    ],
  };
  const parsed = parseConnect(res, 2026);
  it("counts active days and sums contributions as the measure", () => {
    expect(parsed.countByMeasure).toBeUndefined();
    const s = computeStats(parsed, parsed.rows, 2026);
    expect(DeckStats.safeParse(s).success).toBe(true);
    expect(s.count).toBe(3);
    expect(s.activeDays).toBe(3);
    expect(s.measure).toMatchObject({ name: "contributions", unitLabel: "", total: 14, max: 9 });
    expect(s.top).toEqual([]);
    expect(s.highlights.map((h) => h.kind)).toEqual(["first", "last"]);
  });
});
