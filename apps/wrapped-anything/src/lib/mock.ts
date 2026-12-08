// Dev-only stand-in for the backend. Used when VITE_MOCK=1.
import type {
  ColumnMapping, CompareResponse, CreateDeckRequest, CreateDeckResponse, Deck, DeckStats, MapRequest, MapResponse, Story, StoryCard, Verdict,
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
  const noun: Record<string, string> = { books: "Books", movies: "Movies", fitness: "Fitness", music: "Music", meetings: "Meetings", spending: "Spending", other: "Everything" };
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
