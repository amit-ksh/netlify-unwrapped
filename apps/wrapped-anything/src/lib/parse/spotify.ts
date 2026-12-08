import { parseDateLoose } from "../dates";
import type { Parsed, Row } from "../types";

type Rec = Record<string, unknown>;

export function isSpotifyJson(data: unknown): boolean {
  if (!Array.isArray(data) || data.length === 0) return false;
  const r = data.find((x) => x && typeof x === "object") as Rec | undefined;
  if (!r) return false;
  return ("endTime" in r && "trackName" in r) || ("ts" in r && "master_metadata_track_name" in r);
}

const MIN_MS = 30_000;

export function parseSpotify(data: unknown[]): Parsed {
  const rows: Row[] = [];
  let skipped = 0;
  for (const raw of data) {
    const r = (raw ?? {}) as Rec;
    const isNew = "ts" in r;
    const when = String(isNew ? r.ts : r.endTime ?? "");
    const track = String((isNew ? r.master_metadata_track_name : r.trackName) ?? "").trim();
    const artist = String((isNew ? r.master_metadata_album_artist_name : r.artistName) ?? "").trim();
    const ms = Number(isNew ? r.ms_played : r.msPlayed);
    if (!track || !(ms >= MIN_MS)) { skipped++; continue; }
    // Old files store "YYYY-MM-DD HH:MM" in UTC; read it as written so evenings stay evenings.
    const d = parseDateLoose(when, "iso");
    if (!d) { skipped++; continue; }
    rows.push({
      date: d.date, label: track, group: artist || undefined,
      measure: Math.round((ms / 60000) * 100) / 100, hasTime: true,
    });
  }
  return {
    source: "spotify", domain: "music", formatLabel: "Spotify streaming history",
    unit: { singular: "play", plural: "plays" }, groupName: "artists",
    measure: { name: "minutes listened", unitLabel: "min", kind: "duration" },
    rows, skipped,
  };
}
