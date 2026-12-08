import type { DeckStats, Domain, Provider, Source } from "../../shared/api";

/** One normalised record from any export. */
export interface Row {
  date: Date;
  label: string;
  group?: string;
  measure?: number;
  rating?: number;
  hasTime: boolean;
  /** Optional time spent in minutes (Strava moving time). */
  minutes?: number;
}

export type MeasureKind = "plain" | "duration" | "money";

/** Everything stats needs to know about a source, apart from the rows. */
export interface SourceMeta {
  source: Source;
  domain: Domain;
  unit: { singular: string; plural: string };
  /** Plural noun for the group column (authors, artists, ...). */
  groupName?: string;
  measure?: { name: string; unitLabel: string; kind: MeasureKind };
  ratingMax?: number;
  /** Friendly name of what we detected, e.g. "Goodreads library export". */
  formatLabel: string;
  /**
   * Rows are pre-aggregated: each row stands for `measure` items (GitHub: one row per repo per day, measure = commits).
   * Then DeckStats.count is the sum of the measures (total contributions) and activeDays is still the number of distinct days.
   */
  countByMeasure?: boolean;
  /** Ready-made facts from a connected account (win rate, peak rating...). They come first in DeckStats.extras. */
  extraFacts?: DeckStats["extras"];
}

/** Where a connected-account deck came from, shown on the Read screen. */
export interface ConnectInfo {
  provider: Provider;
  username: string;
  displayName?: string;
  year: number;
  partial: boolean;
  note?: string;
}

export interface Parsed extends SourceMeta {
  rows: Row[];
  /** Records in the file that could not be turned into rows. */
  skipped: number;
  /** Set when the rows were fetched from a connected account instead of read from a file. */
  connect?: ConnectInfo;
}

export class ParseError extends Error {}
