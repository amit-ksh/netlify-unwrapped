import type { ConnectRow } from "../../shared/api.ts";
import { ConnectError, MAX_ROWS, clip, makeFetcher, mapLimit } from "./http.ts";
import type { ConnectResult, Fetcher } from "./http.ts";

export const CHESS_USERNAME = /^[A-Za-z0-9_-]{3,25}$/;

interface Side { username?: string; rating?: number; result?: string }
interface ChessGame { white?: Side; black?: Side; end_time?: number; time_class?: string; eco?: string; rules?: string }

const FAMILY_END = new Set(["opening", "defense", "defence", "gambit", "game", "attack", "system", "variation", "countergambit"]);

/** "https://www.chess.com/openings/Sicilian-Defense-Najdorf-6.Be3" -> "Sicilian Defense". */
export function openingName(eco: string | undefined): string | null {
  if (!eco) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(new URL(eco).pathname.split("/").filter(Boolean).pop() ?? "");
  } catch {
    return null;
  }
  const words: string[] = [];
  for (const w of slug.split("-")) {
    if (!w || /^\d/.test(w) || /\.\.\./.test(w)) break; // move numbers start the variation tail
    words.push(w);
    if (FAMILY_END.has(w.toLowerCase())) break;
    if (words.length >= 4) break;
  }
  return words.length ? words.join(" ") : null;
}

export async function fetchChess(username: string, year: number, f: Fetcher = makeFetcher()): Promise<ConnectResult> {
  const user = username.toLowerCase();
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user)}`;
  const profile = await f.json<{ username?: string; name?: string }>(base);
  if (!profile) throw new ConnectError("not_found", `No Chess.com player called ${username}.`);
  const archives = await f.json<{ archives?: string[] }>(`${base}/games/archives`);
  const urls = (archives?.archives ?? []).filter((u) => new RegExp(`/games/${year}/\\d{2}$`).test(u));
  if (!urls.length) throw new ConnectError("empty", `No Chess.com games for ${profile.username ?? username} in ${year}.`);

  const months = await mapLimit(urls, 3, async (u) => (await f.json<{ games?: ChessGame[] }>(u))?.games ?? []);

  const rows: ConnectRow[] = [];
  const classes = new Map<string, number>();
  let wins = 0, peak = 0;
  for (const g of months.flat()) {
    const white = g.white?.username?.toLowerCase() === user;
    const black = g.black?.username?.toLowerCase() === user;
    if ((!white && !black) || !g.end_time) continue;
    const me = white ? g.white! : g.black!;
    const opp = white ? g.black : g.white;
    const iso = new Date(g.end_time * 1000).toISOString();
    if (!iso.startsWith(`${year}-`)) continue;
    rows.push({
      d: `${iso.slice(0, 19)}Z`,
      t: true,
      l: clip(`vs ${opp?.username ?? "opponent"}`),
      g: clip(openingName(g.eco) ?? g.time_class ?? "game"),
    });
    if (me.result === "win") wins++;
    if (typeof me.rating === "number") peak = Math.max(peak, me.rating);
    if (g.time_class) classes.set(g.time_class, (classes.get(g.time_class) ?? 0) + 1);
  }
  if (!rows.length) throw new ConnectError("empty", `No Chess.com games for ${profile.username ?? username} in ${year}.`);

  const favourite = [...classes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const total = rows.length;
  const extras: ConnectResult["extras"] = [
    { key: "winRate", label: "win rate", value: wins / total, format: "percent" },
    { key: "wins", label: "wins", value: wins, format: "number" },
  ];
  if (peak > 0) extras.push({ key: "peakRating", label: "peak rating", value: peak, format: "number" });
  if (favourite) extras.push({ key: "favouriteTimeClass", label: "favourite time control", value: favourite, format: "text" });

  const capped = total > MAX_ROWS;
  return {
    provider: "chess",
    username: profile.username ?? user,
    ...(profile.name ? { displayName: clip(profile.name, 40) } : {}),
    domain: "games",
    unit: { singular: "game", plural: "games" },
    groupName: "openings",
    rows: rows.slice(0, MAX_ROWS),
    extras,
    partial: capped,
    ...(capped ? { note: "Showing the first 20,000 games" } : {}),
  };
}
