import { DeckStats } from "../../shared/api";
import { MONTH_NAMES, dayKey, dayNum, isoOfDayNum, weekdayMon0 } from "./dates";
import type { Row, SourceMeta } from "./types";
import { ParseError } from "./types";

export interface YearCount { year: number; count: number }

/** How many items a row stands for. Always 1, except for pre-aggregated rows (GitHub: commits that day in one repo). */
export function rowWeight(meta: Pick<SourceMeta, "countByMeasure">, r: Row): number {
  return meta.countByMeasure ? Math.max(1, Math.round(r.measure ?? 1)) : 1;
}

/** Total items in the rows (the number shown as "found"). */
export function totalOf(meta: Pick<SourceMeta, "countByMeasure">, rows: Row[]): number {
  return rows.reduce((n, r) => n + rowWeight(meta, r), 0);
}

/** Years that have rows, newest first. `weighted` counts each row by its weight (see rowWeight). */
export function yearsOf(rows: Row[], meta: Pick<SourceMeta, "countByMeasure"> = {}): YearCount[] {
  const m = new Map<number, number>();
  for (const r of rows) m.set(r.date.getFullYear(), (m.get(r.date.getFullYear()) ?? 0) + rowWeight(meta, r));
  return [...m.entries()].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year);
}

/** 2026 if it has data, otherwise the latest year that does. */
export function defaultYear(years: YearCount[], preferred = 2026): number | null {
  if (years.some((y) => y.year === preferred)) return preferred;
  return years[0]?.year ?? null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim() || "Untitled";
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
};

function hour12(h: number): string {
  const ap = h < 12 ? "am" : "pm";
  return `${h % 12 === 0 ? 12 : h % 12}${ap}`;
}

type Extra = DeckStats["extras"][number];

const EXTRA_KEY = /^[a-zA-Z][a-zA-Z0-9]{0,30}$/;

/** Facts from a connected account go first (they are the interesting ones); keys stay unique; at most 8 in all. */
function mergeExtras(facts: Extra[] | undefined, computed: Extra[]): Extra[] {
  const out: Extra[] = [];
  const seen = new Set<string>();
  for (const e of [...(facts ?? []), ...computed]) {
    if (!EXTRA_KEY.test(e.key) || seen.has(e.key)) continue;
    if (typeof e.value === "number" && !Number.isFinite(e.value)) continue;
    seen.add(e.key);
    out.push({ ...e, label: clip(e.label, 60), value: typeof e.value === "string" ? clip(e.value, 120) : e.value });
    if (out.length === 8) break;
  }
  return out;
}

/**
 * Rows + year + source meta -> DeckStats (validated against the contract).
 * Throws ParseError when the year has no rows or the result does not satisfy the contract.
 */
export function computeStats(meta: SourceMeta, allRows: Row[], year: number): DeckStats {
  const rows = allRows.filter((r) => r.date.getFullYear() === year);
  if (!rows.length) throw new ParseError(`No rows found in ${year}.`);
  // count = sum of row weights: rows for plain files, total contributions for GitHub (see rowWeight).
  const wt = (r: Row) => rowWeight(meta, r);
  const total = totalOf(meta, rows);

  const monthly = new Array<number>(12).fill(0);
  const measureMonthly = new Array<number>(12).fill(0);
  const weekday = new Array<number>(7).fill(0);
  const hours = new Array<number>(24).fill(0);
  let timed = 0;
  let measureTotal = 0, measureMax = 0, measureRows = 0, minutesTotal = 0;
  let weekend = 0, night = 0;
  const days = new Map<number, { count: number; measure: number; labels: string[] }>();
  const hasMeasure = !!meta.measure && rows.some((r) => r.measure !== undefined);

  for (const r of rows) {
    const mo = r.date.getMonth();
    const wd = weekdayMon0(r.date);
    const w = wt(r);
    monthly[mo]! += w;
    weekday[wd]! += w;
    if (wd >= 5) weekend += w;
    if (r.hasTime) {
      timed += w;
      const h = r.date.getHours();
      hours[h]! += w;
      if (h >= 22 || h < 5) night += w;
    }
    if (r.measure !== undefined) {
      measureTotal += r.measure; measureRows++;
      measureMonthly[mo]! += r.measure;
      if (r.measure > measureMax) measureMax = r.measure;
    }
    if (r.minutes) minutesTotal += r.minutes;
    const dn = dayNum(r.date);
    const d = days.get(dn) ?? { count: 0, measure: 0, labels: [] };
    d.count += w;
    d.measure += r.measure ?? 0;
    if (d.labels.length < 5 && !d.labels.includes(r.label)) d.labels.push(r.label);
    days.set(dn, d);
  }

  const activeNums = [...days.keys()].sort((a, b) => a - b);
  const activeDays = activeNums.length;

  // Streak and gap.
  let bestStreak = { len: 1, start: activeNums[0]!, end: activeNums[0]! };
  let runStart = activeNums[0]!;
  let bestGap = { len: 0, start: activeNums[0]!, end: activeNums[0]! };
  for (let i = 1; i < activeNums.length; i++) {
    const prev = activeNums[i - 1]!, now = activeNums[i]!;
    if (now - prev === 1) {
      const len = now - runStart + 1;
      if (len > bestStreak.len) bestStreak = { len, start: runStart, end: now };
    } else {
      runStart = now;
      const gap = now - prev - 1;
      if (gap > bestGap.len) bestGap = { len: gap, start: prev + 1, end: now - 1 };
    }
  }

  // Busiest day.
  let busiest = activeNums[0]!;
  for (const n of activeNums) {
    const a = days.get(n)!, b = days.get(busiest)!;
    if (a.count > b.count || (a.count === b.count && a.measure > b.measure)) busiest = n;
  }
  const bd = days.get(busiest)!;

  // Top list: by group when the source has one, otherwise by label.
  const byGroup = rows.some((r) => r.group);
  const tally = new Map<string, { count: number; measure: number }>();
  for (const r of rows) {
    const key = byGroup ? r.group : r.label;
    if (!key) continue;
    const t = tally.get(key) ?? { count: 0, measure: 0 };
    t.count += wt(r);
    t.measure += r.measure ?? 0;
    tally.set(key, t);
  }
  // No group and every row has the same label (GitHub's calendar fallback): a one-line "top" list says nothing.
  const uniformLabels = !byGroup && tally.size <= 1;
  const top = (uniformLabels ? [] : [...tally.entries()])
    .sort((a, b) => b[1].count - a[1].count || b[1].measure - a[1].measure || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([label, t]) => ({ label: clip(label, 120), count: t.count, ...(hasMeasure ? { measure: r2(t.measure) } : {}) }));
  const topName = byGroup ? (meta.groupName ?? "groups") : meta.unit.plural;

  // Highlights.
  const sorted = [...rows].sort((a, b) => a.date.getTime() - b.date.getTime());
  const iso = (r: Row) => dayKey(r.date);
  const highlights: DeckStats["highlights"] = [
    { kind: "first", label: clip(sorted[0]!.label, 120), date: iso(sorted[0]!) },
    { kind: "last", label: clip(sorted[sorted.length - 1]!.label, 120), date: iso(sorted[sorted.length - 1]!) },
  ];
  if (hasMeasure && !uniformLabels) {
    // Remainder rows ("Other contributions") have no group; they are not a standout repo.
    const big = rows.filter((r) => !byGroup || r.group).reduce<Row | null>((m, r) => (r.measure !== undefined && (!m || r.measure > m.measure!) ? r : m), null);
    if (big) {
      const kind = ["books", "fitness", "meetings", "music"].includes(meta.domain) ? "longest" : "biggest";
      highlights.push({ kind, label: clip(big.label, 120), value: r2(big.measure!), date: iso(big) });
    }
  }
  const rated = rows.filter((r) => r.rating !== undefined);
  let rating: DeckStats["rating"];
  if (rated.length) {
    const hi = rated.reduce((m, r) => (r.rating! > m.rating! ? r : m));
    const lo = rated.reduce((m, r) => (r.rating! < m.rating! ? r : m));
    highlights.push({ kind: "highestRated", label: clip(hi.label, 120), value: hi.rating, date: iso(hi) });
    if (lo.rating !== hi.rating) highlights.push({ kind: "lowestRated", label: clip(lo.label, 120), value: lo.rating, date: iso(lo) });
    const max = meta.ratingMax ?? 5;
    rating = { avg: r2(rated.reduce((s, r) => s + r.rating!, 0) / rated.length), count: rated.length, max };
  }

  // Extras: domain-flavoured facts, at most 8.
  const extras: Extra[] = [];
  const add = (key: string, label: string, value: number | string, format: Extra["format"]) =>
    extras.push({ key, label: clip(label, 60), value: typeof value === "string" ? clip(value, 120) : value, format });
  const peak = (arr: number[]) => arr.reduce((bi, v, i) => (v > arr[bi]! ? i : bi), 0);

  add("busiestMonth", "busiest month", MONTH_NAMES[peak(monthly)]!, "text");
  add("weekendShare", `${meta.unit.plural} on weekends`, r2(weekend / total), "percent");
  add("perActiveDay", `${meta.unit.plural} per active day`, r1(total / activeDays), "number");
  if (meta.domain === "fitness" && minutesTotal > 0) add("movingTime", "moving time", Math.round(minutesTotal), "duration");
  if (timed >= total * 0.5 && timed > 0) {
    add("nightShare", "between 10pm and 5am", r2(night / timed), "percent");
    add("peakHour", "peak hour", hour12(peak(hours)), "text");
  }
  if (byGroup) add("uniqueGroups", `different ${meta.groupName ?? "groups"}`, tally.size, "number");
  if (hasMeasure && measureRows > 0 && !meta.countByMeasure) {
    const fmt = meta.measure!.kind === "money" ? "money" : meta.measure!.kind === "duration" ? "duration" : "number";
    add("avgMeasure", `average ${meta.measure!.name} per ${meta.unit.singular}`, r1(measureTotal / measureRows), fmt);
  }
  if (byGroup) {
    const labels = new Map<string, number>();
    for (const r of rows) labels.set(r.label, (labels.get(r.label) ?? 0) + wt(r));
    const [name, n] = [...labels.entries()].sort((a, b) => b[1] - a[1])[0]!;
    if (n >= 3) add("mostRepeated", `most repeated ${meta.unit.singular}`, `${name} (${n}x)`, "text");
  }

  const stats = {
    domain: meta.domain,
    source: meta.source,
    year,
    unit: meta.unit,
    count: total,
    activeDays,
    ...(hasMeasure
      ? {
          measure: { name: meta.measure!.name, unitLabel: meta.measure!.unitLabel, total: r2(measureTotal), max: r2(measureMax) },
          measureMonthly: measureMonthly.map(r2),
        }
      : {}),
    monthly,
    weekday,
    ...(timed >= total * 0.5 && timed > 0 ? { hours } : {}),
    longestStreak: { days: bestStreak.len, start: isoOfDayNum(bestStreak.start), end: isoOfDayNum(bestStreak.end) },
    longestGap: { days: bestGap.len, start: isoOfDayNum(bestGap.start), end: isoOfDayNum(bestGap.end) },
    busiestDay: { date: isoOfDayNum(busiest), count: bd.count, labels: bd.labels.map((l) => clip(l, 120)) },
    topName: clip(topName, 30),
    top,
    highlights: highlights.slice(0, 6),
    ...(rating ? { rating } : {}),
    extras: mergeExtras(meta.extraFacts, extras),
  };

  const res = DeckStats.safeParse(stats);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new ParseError(`The numbers did not pass validation (${issue?.path.join(".") ?? "?"}: ${issue?.message ?? "invalid"}).`);
  }
  return res.data;
}
