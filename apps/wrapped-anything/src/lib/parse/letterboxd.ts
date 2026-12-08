import { cell, findHeader, type CsvTable } from "./csv";
import { parseDateLoose, parseNumberLoose } from "../dates";
import type { Parsed, Row } from "../types";

export function isLetterboxd(headers: string[]): boolean {
  return !!findHeader(headers, "Name") && !!findHeader(headers, "Year") &&
    (!!findHeader(headers, "Watched Date") || !!findHeader(headers, "Letterboxd URI"));
}

export function parseLetterboxd(t: CsvTable): Parsed {
  const nameH = findHeader(t.headers, "Name");
  const yearH = findHeader(t.headers, "Year");
  const ratingH = findHeader(t.headers, "Rating");
  const watchedH = findHeader(t.headers, "Watched Date");
  const dateH = findHeader(t.headers, "Date");
  const rows: Row[] = [];
  let skipped = 0;
  for (const rec of t.records) {
    const d = parseDateLoose(cell(rec, watchedH) || cell(rec, dateH), "iso");
    const name = cell(rec, nameH);
    if (!d || !name) { skipped++; continue; }
    const rating = parseNumberLoose(cell(rec, ratingH));
    const year = Number(cell(rec, yearH));
    rows.push({
      date: d.date,
      label: name,
      group: year >= 1880 && year < 2100 ? `${Math.floor(year / 10) * 10}s` : undefined,
      rating: rating > 0 ? rating : undefined,
      hasTime: false,
    });
  }
  return {
    source: "letterboxd", domain: "movies", formatLabel: "Letterboxd diary",
    unit: { singular: "film", plural: "films" }, groupName: "decades", ratingMax: 5,
    rows, skipped,
  };
}
