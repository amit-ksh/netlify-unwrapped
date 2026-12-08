import { cell, findHeader, type CsvTable } from "./csv";
import { parseDateLoose, parseNumberLoose } from "../dates";
import type { Parsed, Row } from "../types";

export function isStrava(headers: string[]): boolean {
  return !!findHeader(headers, "Activity Date") && !!findHeader(headers, "Activity Type");
}

export function parseStrava(t: CsvTable): Parsed {
  const dateH = findHeader(t.headers, "Activity Date");
  const nameH = findHeader(t.headers, "Activity Name");
  const typeH = findHeader(t.headers, "Activity Type");
  const distH = findHeader(t.headers, "Distance");
  const movingH = findHeader(t.headers, "Moving Time");
  const elapsedH = findHeader(t.headers, "Elapsed Time");
  const rows: Row[] = [];
  let skipped = 0;
  for (const rec of t.records) {
    const d = parseDateLoose(cell(rec, dateH), "mdy");
    if (!d) { skipped++; continue; }
    const type = cell(rec, typeH) || "Workout";
    const dist = parseNumberLoose(cell(rec, distH));
    const secs = parseNumberLoose(cell(rec, movingH)) || parseNumberLoose(cell(rec, elapsedH));
    rows.push({
      date: d.date,
      label: cell(rec, nameH) || type,
      group: type,
      // Strava exports kilometres; very large values mean the file is in metres.
      measure: Number.isFinite(dist) && dist > 0 ? Math.round((dist > 1000 ? dist / 1000 : dist) * 100) / 100 : undefined,
      minutes: Number.isFinite(secs) && secs > 0 ? secs / 60 : undefined,
      hasTime: d.hasTime,
    });
  }
  return {
    source: "strava", domain: "fitness", formatLabel: "Strava activities",
    unit: { singular: "activity", plural: "activities" }, groupName: "activity types",
    measure: { name: "kilometres", unitLabel: "km", kind: "plain" },
    rows, skipped,
  };
}
