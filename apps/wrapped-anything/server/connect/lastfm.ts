import type { ConnectRow } from "../../shared/api.ts";
import { ConnectError, MAX_ROWS, clip, makeFetcher, mapLimit, yearEnd, yearStart } from "./http.ts";
import type { ConnectResult, Fetcher } from "./http.ts";

export const LASTFM_USERNAME = /^[A-Za-z][A-Za-z0-9_-]{1,14}$/;
export const MAX_PAGES = 50;
const PAGE_SIZE = 200;
const API = "https://ws.audioscrobbler.com/2.0/";

interface LfmError { error: number; message?: string }
interface LfmTrack {
  name?: string;
  artist?: { "#text"?: string; name?: string };
  date?: { uts?: string };
  "@attr"?: { nowplaying?: string };
}
interface LfmRecent {
  recenttracks?: { track?: LfmTrack | LfmTrack[]; "@attr"?: { totalPages?: string; total?: string } };
}

const isErr = (v: unknown): v is LfmError => !!v && typeof v === "object" && typeof (v as LfmError).error === "number";

export async function fetchLastfm(username: string, year: number, f: Fetcher = makeFetcher()): Promise<ConnectResult> {
  const key = process.env.LASTFM_API_KEY?.trim();
  if (!key) throw new ConnectError("not_configured", "Last.fm is not set up on this server yet.");
  const call = async <T>(params: Record<string, string>): Promise<T> => {
    const qs = new URLSearchParams({ api_key: key, format: "json", user: username, ...params });
    const body = await f.json<T | LfmError>(`${API}?${qs}`);
    if (body === null) throw new ConnectError("upstream", "Last.fm answered 404.");
    if (isErr(body)) {
      if (body.error === 6) throw new ConnectError("not_found", `No Last.fm user called ${username}.`);
      throw new ConnectError("upstream", `Last.fm error ${body.error}.`);
    }
    return body;
  };

  const info = await call<{ user?: { name?: string; realname?: string } }>({ method: "user.getinfo" });
  const canonicalName = info.user?.name ?? username;
  const realname = info.user?.realname?.trim();

  const page = (n: number) => call<LfmRecent>({
    method: "user.getrecenttracks", from: String(yearStart(year)), to: String(yearEnd(year)),
    limit: String(PAGE_SIZE), extended: "0", page: String(n),
  });
  const first = await page(1);
  const totalPages = Math.max(1, Number(first.recenttracks?.["@attr"]?.totalPages ?? 1) || 1);
  const pagesToGet = Math.min(totalPages, MAX_PAGES);
  const rest = pagesToGet > 1
    ? await mapLimit(Array.from({ length: pagesToGet - 1 }, (_, i) => i + 2), 4, page)
    : [];

  const rows: ConnectRow[] = [];
  const artists = new Set<string>();
  const tracks = new Set<string>();
  for (const p of [first, ...rest]) {
    const raw = p.recenttracks?.track;
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const t of list) {
      const uts = Number(t.date?.uts);
      if (t["@attr"]?.nowplaying === "true" || !Number.isFinite(uts) || !t.name) continue;
      const artist = t.artist?.["#text"] ?? t.artist?.name ?? "";
      rows.push({
        d: `${new Date(uts * 1000).toISOString().slice(0, 19)}Z`,
        t: true,
        l: clip(t.name),
        ...(artist ? { g: clip(artist) } : {}),
      });
      if (artist) artists.add(artist.toLowerCase());
      tracks.add(`${artist.toLowerCase()}\u0000${t.name.toLowerCase()}`);
    }
  }
  if (!rows.length) throw new ConnectError("empty", `No Last.fm scrobbles for ${canonicalName} in ${year}.`);

  const capped = totalPages > MAX_PAGES || rows.length > MAX_ROWS;
  return {
    provider: "lastfm",
    username: canonicalName,
    ...(realname ? { displayName: clip(realname, 40) } : {}),
    domain: "music",
    unit: { singular: "scrobble", plural: "scrobbles" },
    groupName: "artists",
    rows: rows.slice(0, MAX_ROWS),
    extras: [
      { key: "distinctArtists", label: "different artists", value: artists.size, format: "number" },
      { key: "distinctTracks", label: "different tracks", value: tracks.size, format: "number" },
    ],
    partial: capped,
    ...(capped ? { note: `Showing the latest ${(MAX_PAGES * PAGE_SIZE).toLocaleString("en-US")} scrobbles of ${year}` } : {}),
  };
}
