import { hasHeaders } from "./csv";
import { parseCsv, type CsvTable } from "./csv";
import { isGoodreads, parseGoodreads } from "./goodreads";
import { isLetterboxd, parseLetterboxd } from "./letterboxd";
import { isStrava, parseStrava } from "./strava";
import { isSpotifyJson, parseSpotify } from "./spotify";
import { isIcs, parseIcs } from "./ics";
import { ParseError, type Parsed } from "../types";

export interface InputFile { name: string; text: string }

/** What we found in the dropped file(s): either a finished parse, or a CSV that needs column mapping. */
export type Detected =
  | { kind: "parsed"; parsed: Parsed; fileName: string }
  | { kind: "needs-mapping"; table: CsvTable; fileName: string };

const ext = (n: string) => n.toLowerCase().split(".").pop() ?? "";

/** Spotify exports come as several files. */
function mergeJson(files: InputFile[]): unknown[] {
  const all: unknown[] = [];
  for (const f of files) {
    let data: unknown;
    try { data = JSON.parse(f.text); } catch { throw new ParseError(`${f.name} is not valid JSON.`); }
    if (!Array.isArray(data)) throw new ParseError(`${f.name} is JSON, but not a Spotify streaming history.`);
    all.push(...data);
  }
  return all;
}

export function detectAndParse(files: InputFile[]): Detected {
  if (!files.length) throw new ParseError("No file was provided.");
  const first = files[0]!;
  const e = ext(first.name);
  const head = first.text.trimStart().slice(0, 1);

  if (e === "ics" || isIcs(first.text)) {
    const parsed = parseIcs(first.text);
    return { kind: "parsed", parsed, fileName: first.name };
  }
  if (e === "json" || head === "[" || head === "{") {
    const data = mergeJson(files);
    if (!isSpotifyJson(data)) throw new ParseError("That JSON does not look like a Spotify streaming history (StreamingHistory*.json or Streaming_History_Audio_*.json).");
    return { kind: "parsed", parsed: parseSpotify(data), fileName: files.length > 1 ? `${files.length} Spotify files` : first.name };
  }
  if (e === "zip") throw new ParseError("Please unzip the export first and drop the file inside (for example activities.csv or StreamingHistory0.json).");

  const table = parseCsv(first.text);
  if (!table.headers.length || !table.records.length) throw new ParseError("That file has no rows I can read. Is it a CSV with a header row?");
  const h = table.headers;
  if (isGoodreads(h)) return { kind: "parsed", parsed: parseGoodreads(table), fileName: first.name };
  if (isLetterboxd(h)) return { kind: "parsed", parsed: parseLetterboxd(table), fileName: first.name };
  if (isStrava(h)) return { kind: "parsed", parsed: parseStrava(table), fileName: first.name };
  if (hasHeaders(h, "ts", "master_metadata_track_name")) throw new ParseError("That looks like Spotify data saved as CSV. Please use the original .json files.");
  return { kind: "needs-mapping", table, fileName: first.name };
}
