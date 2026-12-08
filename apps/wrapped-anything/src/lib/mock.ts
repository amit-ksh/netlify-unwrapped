// Dev-only stand-in for the backend. Used when VITE_MOCK=1.
import type {
  ColumnMapping, CompareResponse, ConnectResponse, ConnectRow, CreateDeckRequest, CreateDeckResponse, Deck, DeckStats, MapRequest, MapResponse, Provider, Story, StoryCard, Verdict,
} from "../../shared/api";
import { ApiClientError } from "./api";
import { MONTH_NAMES, WEEKDAY_NAMES } from "./dates";
import { fmtInt, fmtMeasureTotal, fmtPercent } from "./format";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const store = (slug: string) => `wa:mock:${slug}`;

export async function mapColumns(req: MapRequest): Promise<MapResponse> {
  await wait(700);
  const h = req.headers;
  const find = (re: RegExp) => h.find((x) => re.test(x));
  const date = find(/date|time|day/i) ?? h[0]!;
  const label = find(/narration|desc|name|merchant|title|details/i) ?? h[1] ?? h[0]!;
  const amount = find(/withdraw|debit|amount|spent/i);
  const sampleDate = req.sample[0]?.[h.indexOf(date)] ?? "";
  const dmy = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(sampleDate);
  const mapping: ColumnMapping = {
    domain: amount ? "spending" : "other",
    unit: amount ? { singular: "purchase", plural: "purchases" } : { singular: "entry", plural: "entries" },
    date, label,
    measure: amount ? { column: amount, name: "spent", unitLabel: "₹" } : undefined,
    amountSign: "positive",
    dateFormat: dmy ? "dmy" : "iso",
    confidence: 0.86,
    note: amount ? "Looks like a bank statement. Each row is a purchase." : "Looks like a simple log with dates.",
  };
  return { mapping, cached: false };
}

function pickRef(stats: DeckStats, key: string) {
  return stats.extras.find((e) => e.key === key);
}

function buildStory(stats: DeckStats, name?: string): Story {
  const u = stats.unit;
  const topMonth = MONTH_NAMES[stats.monthly.indexOf(Math.max(...stats.monthly))]!;
  const topDay = WEEKDAY_NAMES[stats.weekday.indexOf(Math.max(...stats.weekday))]!;
  const who = name ? `${name}'s` : "Your";
  const noun: Record<string, string> = { books: "Books", movies: "Movies", fitness: "Fitness", music: "Music", meetings: "Meetings", spending: "Spending", code: "Code", games: "Chess", other: "Everything" };
  const night = pickRef(stats, "nightShare");
  const persona =
    night && typeof night.value === "number" && night.value > 0.2 ? { name: "The Midnight Regular", line: `A fifth of your ${u.plural} happen after dark, and honestly, same.` }
    : stats.longestStreak.days >= 7 ? { name: "The Streak Keeper", line: `${stats.longestStreak.days} days in a row. Consistency looks good on you.` }
    : { name: "The Steady Collector", line: `${topMonth} was your big month, ${topDay}s your favourite day.` };

  const cards: StoryCard[] = [
    { kind: "intro", headline: `${who} ${stats.year} in ${noun[stats.domain]}`, body: "Swipe through the highlights. Numbers checked, jokes optional." },
    { kind: "number", ref: "count", headline: `${fmtInt(stats.count)} ${stats.count === 1 ? u.singular : u.plural}`, body: `Spread over ${stats.activeDays} different days. That is a lot of showing up.` },
  ];
  if (stats.measure) cards.push({ kind: "number", ref: "measure", headline: `That adds up to ${fmtMeasureTotal(stats)}`, body: `${stats.measure.name} is a funny thing to keep a tally of, but here we are.` });
  const fact = stats.extras.find((e) => e.key === "winRate" || e.key === "prsMerged" || e.key === "lovedTracks");
  if (fact && stats.measure === undefined) cards.push({ kind: "number", ref: "extras", pick: fact.key, headline: fact.label, body: "A number worth a second look." });
  if (stats.top.length) cards.push({ kind: "top", ref: "top", headline: `Your top ${stats.topName ?? "picks"}`, body: `${stats.top[0]!.label} led the pack with ${stats.top[0]!.count}.` });
  cards.push({ kind: "months", ref: "monthly", headline: `${topMonth} was the peak`, body: `The year had a shape, and ${topMonth} was its loudest month.` });
  cards.push({ kind: "rhythm", ref: stats.hours ? "hours" : "weekday", headline: `${topDay}s were your day`, body: night ? `${fmtPercent(Number(night.value))} of it happened between 10pm and 5am.` : "Your week has a clear favourite." });
  cards.push({ kind: "streak", ref: "longestStreak", headline: `${stats.longestStreak.days} days in a row`, body: `Your longest run, ${stats.longestStreak.start} to ${stats.longestStreak.end}.` });
  if (stats.longestGap.days >= 5) cards.push({ kind: "streak", ref: "longestGap", headline: `Then you vanished for ${stats.longestGap.days} days`, body: "No judgement. Everyone needs a break." });
  const hi = stats.highlights.findIndex((h) => h.kind === "longest" || h.kind === "biggest" || h.kind === "highestRated");
  if (hi >= 0) cards.push({ kind: "highlight", ref: "highlights", pick: String(hi), headline: stats.highlights[hi]!.label, body: "The one that stood out from everything else." });
  cards.push({ kind: "persona", headline: persona.name, body: persona.line });
  cards.push({ kind: "outro", headline: `That was ${stats.year}`, body: "Share it, save it, or dare a friend to beat it." });
  while (cards.length > 10) cards.splice(cards.findIndex((c) => c.kind === "highlight" || c.kind === "streak" && c.ref === "longestGap"), 1);
  return { title: `${who} ${stats.year} in ${noun[stats.domain]}`, persona, cards, fallback: true };
}

const rnd = (n = 8) => Array.from({ length: n }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");

export async function createDeck(req: CreateDeckRequest): Promise<CreateDeckResponse> {
  await wait(1800);
  const slug = rnd();
  const deck: Deck = { slug, name: req.name || null, stats: req.stats, story: buildStory(req.stats, req.name), createdAt: new Date().toISOString() };
  localStorage.setItem(store(slug), JSON.stringify(deck));
  return { slug, deleteKey: rnd(24), deck };
}

export async function getDeck(slug: string): Promise<Deck> {
  await wait(350);
  const raw = localStorage.getItem(store(slug));
  if (!raw) throw new ApiClientError(404, "not_found");
  return JSON.parse(raw) as Deck;
}

export async function deleteDeck(slug: string, _key: string): Promise<void> {
  await wait(200);
  localStorage.removeItem(store(slug));
}

export async function compareDecks(a: string, b: string): Promise<CompareResponse> {
  await wait(900);
  const [da, db] = await Promise.all([getDeck(a), getDeck(b)]);
  if (da.stats.domain !== db.stats.domain) throw new ApiClientError(400, "different_domains");
  const na = da.name ?? "Deck A", nb = db.name ?? "Deck B";
  const more = da.stats.count >= db.stats.count ? [na, da, nb, db] as const : [nb, db, na, da] as const;
  const streak = da.stats.longestStreak.days >= db.stats.longestStreak.days ? na : nb;
  const verdict: Verdict = {
    headline: `${more[0]} edges it`,
    lines: [
      `${more[0]} logged ${fmtInt(more[1].stats.count)} ${more[1].stats.unit.plural} against ${fmtInt(more[3].stats.count)} for ${more[2]}.`,
      `${streak} kept the longest streak, ${Math.max(da.stats.longestStreak.days, db.stats.longestStreak.days)} days.`,
    ],
    fallback: true,
  };
  return { a: da, b: db, verdict, cached: false };
}

// ---------------------------------------------------------------- connect (mock)
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashOf = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const p2 = (n: number) => String(n).padStart(2, "0");
const pickOne = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)]!;

/** Every calendar day of `year` up to today (or the whole year when it is over). */
function daysOf(year: number): { iso: string; dow: number; i: number }[] {
  const out: { iso: string; dow: number; i: number }[] = [];
  const last = Math.min(Date.UTC(year, 11, 31), Date.now());
  for (let t = Date.UTC(year, 0, 1), i = 0; t <= last; t += 86400000, i++) {
    const d = new Date(t);
    out.push({ iso: d.toISOString().slice(0, 10), dow: (d.getUTCDay() + 6) % 7, i });
  }
  return out;
}

const REPOS = ["wrapped-anything", "dotfiles", "tiny-router", "notes-cli", "garden-api", "pixel-snow", "advent-of-code"];
const ARTISTS: [string, string[]][] = [
  ["Khruangbin", ["Maria También", "Time (You and I)", "August 10"]], ["Tame Impala", ["Let It Happen", "The Less I Know the Better"]],
  ["Phoebe Bridgers", ["Motion Sickness", "Kyoto", "Garden Song"]], ["Bonobo", ["Kerala", "Cirrus", "Linked"]],
  ["Four Tet", ["Baby", "Two Thousand and Seventeen"]], ["Hania Rani", ["Esja", "Eden"]], ["Mitski", ["Nobody", "Washing Machine Heart"]],
  ["Caribou", ["Can't Do Without You", "Sun"]], ["Radiohead", ["Weird Fishes", "Nude", "Reckoner"]], ["Nils Frahm", ["Says", "Ambre"]],
];
const OPENINGS = ["Sicilian Defense", "Italian Game", "Queen's Gambit", "London System", "French Defense", "Caro-Kann Defense", "Ruy Lopez", "King's Indian Defense", "Scandinavian Defense"];
const OPPONENTS = ["rook_and_roll", "pawnstar88", "queenside_kid", "mate_in_two", "zugzwang42", "fianchetto", "blunder_buss", "castle_crasher", "endgame_ed", "tempo_tim"];

export async function connect(provider: Provider, username: string, year: number): Promise<ConnectResponse> {
  await wait(1900);
  const u = username.trim();
  const low = u.toLowerCase();
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(u)) throw new ApiClientError(400, "invalid");
  if (low.includes("notfound") || low.includes("nobody")) throw new ApiClientError(404, "not_found");
  if (low.includes("unconfigured")) throw new ApiClientError(503, "not_configured");
  if (low.includes("ratelimit")) throw new ApiClientError(429, "rate_limited");
  if (low.includes("upstream")) throw new ApiClientError(502, "upstream");
  if (low.includes("empty") && year >= 2026) throw new ApiClientError(422, "empty");

  const r = seeded(hashOf(`${provider}:${low}:${year}`));
  const days = daysOf(year);
  const rows: ConnectRow[] = [];

  if (provider === "github") {
    for (const d of days) {
      const season = 0.55 + 0.35 * Math.sin((d.i / 365) * Math.PI * 4 + 1);
      if (r() > (d.dow >= 5 ? 0.3 : 0.82) * season + 0.08) continue;
      const n = 1 + Math.floor(r() * r() * 3);
      const picked = new Set<string>();
      for (let k = 0; k < n; k++) picked.add(REPOS[Math.floor(r() * r() * REPOS.length)]!);
      for (const repo of picked) rows.push({ d: d.iso, l: `${low}/${repo}`, g: `${low}/${repo}`, m: 1 + Math.floor(r() * r() * 16) + (r() < 0.02 ? 25 : 0) });
    }
    return {
      provider, username: u, displayName: u.length > 2 ? u[0]!.toUpperCase() + u.slice(1) + " Lovelace" : undefined, domain: "code",
      unit: { singular: "contribution", plural: "contributions" }, groupName: "repos", measure: { name: "commits", unitLabel: "commits" },
      rows, extras: [{ key: "prsMerged", label: "pull requests merged", value: 48 + Math.floor(r() * 40), format: "number" }, { key: "reviews", label: "code reviews", value: 20 + Math.floor(r() * 30), format: "number" }],
      partial: false, note: "Public contributions only", cached: false,
    };
  }

  if (provider === "lastfm") {
    for (const d of days) {
      if (r() > 0.62) continue;
      const n = 1 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const [artist, tracks] = ARTISTS[Math.floor(r() * r() * ARTISTS.length)]!;
        const hour = r() < 0.55 ? 19 + Math.floor(r() * 5) : 8 + Math.floor(r() * 11);
        rows.push({ d: `${d.iso}T${p2(hour % 24)}:${p2(Math.floor(r() * 60))}:00Z`, l: pickOne(r, tracks), g: artist, t: true });
      }
    }
    return {
      provider, username: u, domain: "music", unit: { singular: "scrobble", plural: "scrobbles" }, groupName: "artists", rows,
      extras: [{ key: "lovedTracks", label: "loved tracks", value: 20 + Math.floor(r() * 60), format: "number" }],
      partial: false, cached: false,
    };
  }

  let rating = 1380;
  let peak = rating;
  let wins = 0;
  for (const d of days) {
    if (r() > 0.42) continue;
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const won = r() < 0.52;
      if (won) wins++;
      rating += won ? 6 : -6 + (r() < 0.2 ? 3 : 0);
      peak = Math.max(peak, rating);
      const hour = r() < 0.5 ? 21 + Math.floor(r() * 3) : 12 + Math.floor(r() * 9);
      rows.push({ d: `${d.iso}T${p2(hour % 24)}:${p2(Math.floor(r() * 60))}:00Z`, l: `vs ${pickOne(r, OPPONENTS)}`, g: pickOne(r, OPENINGS.slice(0, 3 + Math.floor(r() * 6))), t: true });
    }
  }
  return {
    provider, username: u, domain: "games", unit: { singular: "game", plural: "games" }, groupName: "openings", rows,
    extras: [
      { key: "winRate", label: "of games won", value: Math.round((wins / Math.max(1, rows.length)) * 100) / 100, format: "percent" },
      { key: "peakRating", label: "peak rating", value: Math.round(peak), format: "number" },
    ],
    partial: rows.length >= 300, note: rows.length >= 300 ? "Showing your most recent games" : undefined, cached: false,
  };
}
