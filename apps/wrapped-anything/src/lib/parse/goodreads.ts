import { cell, findHeader, type CsvTable } from "./csv";
import { parseDateLoose, parseNumberLoose } from "../dates";
import type { Parsed, Row } from "../types";

export function isGoodreads(headers: string[]): boolean {
  return !!findHeader(headers, "Exclusive Shelf") && !!findHeader(headers, "Title") && !!findHeader(headers, "Date Read");
}

export function parseGoodreads(t: CsvTable): Parsed {
  const h = {
    title: findHeader(t.headers, "Title"),
    author: findHeader(t.headers, "Author"),
    pages: findHeader(t.headers, "Number of Pages"),
    rating: findHeader(t.headers, "My Rating"),
    read: findHeader(t.headers, "Date Read"),
    shelf: findHeader(t.headers, "Exclusive Shelf"),
  };
  const rows: Row[] = [];
  let skipped = 0;
  for (const rec of t.records) {
    if (cell(rec, h.shelf).toLowerCase() !== "read") { skipped++; continue; }
    const d = parseDateLoose(cell(rec, h.read), "ymd");
    const title = cell(rec, h.title);
    if (!d || !title) { skipped++; continue; }
    const pages = parseNumberLoose(cell(rec, h.pages));
    const rating = parseNumberLoose(cell(rec, h.rating));
    rows.push({
      date: d.date,
      label: title.replace(/\s*\([^)]*#\d+[^)]*\)\s*$/, ""), // drop "(Series, #3)"
      group: cell(rec, h.author) || undefined,
      measure: pages > 0 ? pages : undefined,
      rating: rating > 0 ? rating : undefined,
      hasTime: false,
    });
  }
  return {
    source: "goodreads", domain: "books", formatLabel: "Goodreads library export",
    unit: { singular: "book", plural: "books" }, groupName: "authors",
    measure: { name: "pages", unitLabel: "pages", kind: "plain" }, ratingMax: 5,
    rows, skipped,
  };
}
