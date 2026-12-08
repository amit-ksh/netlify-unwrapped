import type { ConnectResponse } from "../../../shared/api";
import { parseDateLoose } from "../dates";
import type { Parsed, Row, SourceMeta } from "../types";

const FORMAT_LABEL: Record<ConnectResponse["provider"], string> = {
  github: "GitHub contributions",
  lastfm: "Last.fm scrobbles",
  chess: "Chess.com games",
};

/**
 * Turn a /api/connect response into the same Parsed shape the file parsers produce, so the Read screen,
 * computeStats and "Make my Wrapped" work unchanged. Rows outside `year` (a time zone can push a late-night row
 * across New Year) and rows with an unreadable date are dropped and counted in `skipped`.
 */
export function parseConnect(res: ConnectResponse, year: number): Parsed {
  const rows: Row[] = [];
  let skipped = 0;
  for (const c of res.rows) {
    const d = parseDateLoose(c.d, "iso");
    if (!d || d.date.getFullYear() !== year) { skipped++; continue; }
    rows.push({
      date: d.date,
      label: c.l,
      ...(c.g ? { group: c.g } : {}),
      ...(c.m !== undefined ? { measure: c.m } : {}),
      hasTime: c.t === true && d.hasTime,
    });
  }

  // DeckStats caps unitLabel at 12 characters ("contributions" is 13): fall back to no label, the name still reads fine.
  const measure: SourceMeta["measure"] = res.measure ? { name: res.measure.name, unitLabel: res.measure.unitLabel.length <= 12 ? res.measure.unitLabel : "", kind: "plain" } : undefined;
  return {
    source: res.provider,
    domain: res.domain,
    formatLabel: FORMAT_LABEL[res.provider],
    unit: res.unit,
    ...(res.groupName ? { groupName: res.groupName } : {}),
    ...(measure ? { measure } : {}),
    // GitHub with a token: one row per repo per day, m = commits, so the count is the sum of m (contributions).
    // GitHub without a token: one row per active day (unit "active day"), so count = rows and the measure holds the contributions.
    ...(res.provider === "github" && measure && res.unit.singular === "contribution" ? { countByMeasure: true } : {}),
    ...(res.extras.length ? { extraFacts: res.extras } : {}),
    rows,
    skipped,
    connect: {
      provider: res.provider,
      username: res.username,
      ...(res.displayName ? { displayName: res.displayName } : {}),
      year,
      partial: res.partial,
      ...(res.note ? { note: res.note } : {}),
    },
  };
}
