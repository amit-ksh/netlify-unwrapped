// API contract for Wrapped Anything. Shared by the server (validation) and the browser (types).
// The browser parses the export file and computes DeckStats locally: the raw file never leaves
// the device. Only aggregates (and, for unknown CSVs, the header row + 5 sample rows) are sent.
import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
const num = z.number().finite();
const nonNeg = num.min(0);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ---------- Domains and sources ----------
export const DOMAINS = ["books", "movies", "fitness", "music", "meetings", "spending", "other"] as const;
export const Domain = z.enum(DOMAINS);
export type Domain = z.infer<typeof Domain>;

/** Built-in parsers, plus "csv" for any CSV read through the AI column mapping. */
export const SOURCES = ["goodreads", "letterboxd", "strava", "spotify", "ics", "csv"] as const;
export const Source = z.enum(SOURCES);
export type Source = z.infer<typeof Source>;

// ---------- POST /api/map : AI column mapping for an unknown CSV ----------
export const MapRequest = z.object({
  fileName: z.string().max(120).optional(),
  headers: z.array(z.string().max(80)).min(1).max(60),
  sample: z.array(z.array(z.string().max(200)).max(60)).min(1).max(5),
});
export type MapRequest = z.infer<typeof MapRequest>;

/** Column names below must be exact entries of MapRequest.headers (server enforces). */
export const ColumnMapping = z.object({
  domain: Domain,
  /** What one row is, e.g. { singular: "purchase", plural: "purchases" }. */
  unit: z.object({ singular: text(30), plural: text(30) }),
  date: text(80),
  /** Separate time column, if the date column has no time. */
  time: text(80).optional(),
  /** Short name of the row: book title, merchant, track, meeting subject. */
  label: text(80),
  /** Column to rank in the "top" list: author, artist, category, merchant. */
  group: text(80).optional(),
  groupName: text(30).optional(), // plural noun for the group, e.g. "authors"
  measure: z.object({ column: text(80), name: text(30), unitLabel: z.string().max(12) }).optional(), // e.g. pages, km, "₹"
  /** For money: how to read signed amounts. "negative" = spend is stored as negative numbers. */
  amountSign: z.enum(["positive", "negative", "abs"]).optional(),
  rating: z.object({ column: text(80), max: z.number().int().min(1).max(10) }).optional(),
  dateFormat: z.enum(["iso", "dmy", "mdy", "ymd", "unix"]).default("iso"),
  confidence: num.min(0).max(1),
  note: z.string().max(200), // one friendly sentence shown to the user ("Looks like a bank statement")
});
export type ColumnMapping = z.infer<typeof ColumnMapping>;
export interface MapResponse { mapping: ColumnMapping; cached: boolean }

// ---------- DeckStats : computed in the browser, validated by the server ----------
const Span = z.object({ days: z.number().int().min(0).max(366), start: isoDate, end: isoDate });

export const DeckStats = z.object({
  domain: Domain,
  source: Source,
  year: z.number().int().min(2000).max(2100),
  unit: z.object({ singular: text(30), plural: text(30) }),
  /** Rows in the chosen year. */
  count: z.number().int().min(1).max(1_000_000),
  activeDays: z.number().int().min(1).max(366),
  /** Optional summed quantity: pages, km, minutes listened, money spent. */
  measure: z.object({ name: text(30), unitLabel: z.string().max(12), total: nonNeg, max: nonNeg.optional() }).optional(),
  monthly: z.array(nonNeg).length(12), // row counts Jan..Dec
  measureMonthly: z.array(nonNeg).length(12).optional(),
  weekday: z.array(nonNeg).length(7), // Mon..Sun
  hours: z.array(nonNeg).length(24).optional(), // only when rows have times
  longestStreak: Span, // consecutive active days
  longestGap: Span, // longest run of inactive days between first and last activity
  busiestDay: z.object({ date: isoDate, count: z.number().int().min(1), labels: z.array(text(120)).max(5) }),
  topName: text(30).optional(), // plural noun for the top list, e.g. "authors", "artists"
  top: z.array(z.object({ label: text(120), count: z.number().int().min(1), measure: nonNeg.optional() })).max(10),
  highlights: z.array(z.object({
    kind: z.enum(["first", "last", "biggest", "longest", "highestRated", "lowestRated"]),
    label: text(120),
    value: num.optional(),
    date: isoDate.optional(),
  })).max(6),
  rating: z.object({ avg: num.min(0).max(10), count: z.number().int().min(1), max: z.number().int().min(1).max(10) }).optional(),
  /** Domain-specific facts, e.g. { key: "nightShare", label: "after 10pm", value: 0.31, format: "percent" }. */
  extras: z.array(z.object({
    key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,30}$/),
    label: text(60),
    value: z.union([num, text(120)]),
    format: z.enum(["number", "percent", "duration", "money", "text"]).default("number"),
  })).max(8),
});
export type DeckStats = z.infer<typeof DeckStats>;

// ---------- Story : written by AI Gateway on the server ----------
/**
 * Paths a card may point at. The browser renders the number from stats; the AI only writes words.
 * Server drops cards whose ref resolves to nothing for this deck.
 */
export const STAT_REFS = [
  "count", "activeDays", "measure", "monthly", "weekday", "hours", "longestStreak", "longestGap",
  "busiestDay", "top", "highlights", "rating", "extras",
] as const;
export const StatRef = z.enum(STAT_REFS);

export const CARD_KINDS = ["intro", "number", "top", "months", "rhythm", "streak", "highlight", "persona", "outro"] as const;
export const StoryCard = z.object({
  kind: z.enum(CARD_KINDS),
  ref: StatRef.optional(), // required for number/top/months/rhythm/streak/highlight
  /** For ref "extras" or "highlights": which entry (extras key, or highlights index as a string). */
  pick: z.string().max(31).optional(),
  headline: text(90),
  body: z.string().max(220),
});
export type StoryCard = z.infer<typeof StoryCard>;

export const Story = z.object({
  title: text(60), // "Your 2026 in Books"
  persona: z.object({ name: text(40), line: text(160) }), // "The Midnight Finisher"
  cards: z.array(StoryCard).min(5).max(10), // starts with intro, ends with outro
  /** True when AI was unavailable or over budget and a template story was used. */
  fallback: z.boolean().default(false),
});
export type Story = z.infer<typeof Story>;

// ---------- Decks ----------
export const CreateDeckRequest = z.object({
  name: z.string().trim().max(40).optional(), // shown as "Asha's 2026 in Books"
  stats: DeckStats,
});
export type CreateDeckRequest = z.infer<typeof CreateDeckRequest>;
/** deleteKey is shown once and kept in localStorage ("wa:deck:<slug>"). */
export interface CreateDeckResponse { slug: string; deleteKey: string; deck: Deck }

export interface Deck {
  slug: string;
  name: string | null;
  stats: DeckStats;
  story: Story;
  createdAt: string;
}
// GET /api/decks/:slug -> Deck (404 { error: "not_found" })
// DELETE /api/decks/:slug, header X-Delete-Key -> 204

// ---------- Compare ----------
export const CompareRequest = z.object({ a: z.string().max(20), b: z.string().max(20) });
export const Verdict = z.object({
  headline: text(90), // "Two readers, one obsession"
  lines: z.array(text(160)).min(2).max(4), // each names who wins at what, numbers only from stats
  fallback: z.boolean().default(false),
});
export type Verdict = z.infer<typeof Verdict>;
export interface CompareResponse { a: Deck; b: Deck; verdict: Verdict; cached: boolean }
// POST /api/compare { a, b } -> CompareResponse. Same-domain only (400 { error: "different_domains" }).

// ---------- Errors ----------
/** All errors: { error: string; message?: string }. 400 invalid, 404 not_found, 413 too_large, 429 rate_limited. */
export interface ApiError { error: string; message?: string }
