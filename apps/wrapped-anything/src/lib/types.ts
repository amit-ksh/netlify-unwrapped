import type { Domain, Source } from "../../shared/api";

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
}

export interface Parsed extends SourceMeta {
  rows: Row[];
  /** Records in the file that could not be turned into rows. */
  skipped: number;
}

export class ParseError extends Error {}
