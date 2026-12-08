import { AsyncLocalStorage } from "node:async_hooks";
import { NetlifyDB } from "@netlify/database-dev";
import type { Hono } from "hono";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { CompareRequest, DeckStats } from "../shared/api.ts";
import type { CompareResponse, ConnectResponse, CreateDeckResponse, Deck, MapResponse, Story } from "../shared/api.ts";

const database = new NetlifyDB();
const clientIp = new AsyncLocalStorage<string>();
let visitorIp = "192.0.2.100";
let visitorNumber = 100;
vi.mock("@netlify/server", () => ({ getContext: () => ({ ip: clientIp.getStore() ?? visitorIp }) }));
vi.mock("../netlify/server/spa-shell.ts", () => ({
  spaShell: `<!doctype html><html><head><title>Wrapped Anything</title><meta name="description" content="x"></head><body><div id="root"></div></body></html>`,
}));

let app: Hono;
let pool: { query: (s: string, v?: unknown[]) => Promise<{ rows: any[] }>; end(): Promise<void> };
let aiConfig: { timeoutMs: number; dailyCap: number };
let guard: typeof import("../server/guard.ts");
let template: typeof import("../server/template.ts");

beforeAll(async () => {
  vi.stubEnv("NETLIFY_DB_URL", await database.start());
  vi.stubEnv("NETLIFY_DB_DRIVER", "server");
  vi.stubEnv("NETLIFY_DEV", "true");
  vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.test");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  await database.applyMigrations("netlify/database/migrations");
  app = (await import("../netlify/server/index.ts")).default;
  pool = (await import("../server/db.ts")).pool;
  aiConfig = (await import("../server/ai.ts")).aiConfig;
  guard = await import("../server/guard.ts");
  template = await import("../server/template.ts");
}, 30_000);

afterAll(async () => {
  if (pool) await pool.end();
  await database.stop();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  visitorIp = `192.0.2.${++visitorNumber}`;
  aiConfig.timeoutMs = 15_000;
  aiConfig.dailyCap = 300;
  await pool.query("DELETE FROM ai_calls");
  await pool.query("DELETE FROM ai_cache");
  await pool.query("DELETE FROM comparisons");
  await pool.query("DELETE FROM connect_cache");
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------- fixtures and helpers ----------
function stats(over: Partial<DeckStats> = {}): DeckStats {
  return {
    domain: "books", source: "goodreads", year: 2026,
    unit: { singular: "book", plural: "books" },
    count: 42, activeDays: 30,
    measure: { name: "pages", unitLabel: "pages", total: 12340, max: 612 },
    monthly: [3, 4, 2, 5, 3, 4, 6, 2, 3, 4, 3, 3],
    weekday: [4, 3, 5, 4, 6, 9, 11],
    longestStreak: { days: 9, start: "2026-03-03", end: "2026-03-11" },
    longestGap: { days: 21, start: "2026-08-01", end: "2026-08-21" },
    busiestDay: { date: "2026-07-04", count: 3, labels: ["Dune", "Emma"] },
    topName: "authors",
    top: [{ label: "Ursula K. Le Guin", count: 5 }, { label: "Octavia Butler", count: 3 }],
    highlights: [{ kind: "first", label: "Piranesi", date: "2026-01-02" }],
    rating: { avg: 4.2, count: 30, max: 5 },
    extras: [{ key: "nightShare", label: "read after 10pm", value: 0.31, format: "percent" }],
    ...over,
  } as DeckStats;
}

function aiStory(over: Partial<Story> = {}) {
  return {
    title: "Your 2026 in Books",
    persona: { name: "The Weekend Page-Turner", line: "Saturdays belong to the couch." },
    cards: [
      { kind: "intro", headline: "Your year in books", body: "Let's see what you were up to." },
      { kind: "number", ref: "count", headline: "42 books", body: "That is 42 books. You read 500 hours too." },
      { kind: "top", ref: "top", headline: "Le Guin fan club", body: "Five books deep with one author." },
      { kind: "months", ref: "monthly", headline: "July was busy", body: "A summer of reading." },
      { kind: "rhythm", ref: "hours", headline: "A night owl", body: "Nope, hours is missing here." },
      { kind: "persona", headline: "The Weekend Page-Turner", body: "Saturdays belong to the couch." },
      { kind: "outro", headline: "That's a wrap", body: "Go compare with a friend." },
    ],
    fallback: false,
    ...over,
  };
}

const toolReply = (input: unknown, name = "write_story") =>
  new Response(JSON.stringify({ content: [{ type: "tool_use", name, input }] }), { status: 200 });

function stubGateway(handler: (body: any, init: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
    handler(JSON.parse(String(init?.body)), init ?? {}));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function request(path: string, method = "GET", payload?: unknown, headers?: HeadersInit, ip = visitorIp) {
  const requestHeaders = new Headers(headers);
  if (payload !== undefined) requestHeaders.set("Content-Type", "application/json");
  return clientIp.run(ip, () =>
    app.request(path, { method, headers: requestHeaders, body: payload === undefined ? undefined : typeof payload === "string" ? payload : JSON.stringify(payload) }));
}

async function createDeck(s = stats(), name?: string) {
  const res = await request("/api/decks", "POST", { stats: s, name });
  expect(res.status).toBe(201);
  return (await res.json()) as CreateDeckResponse;
}

// ---------- tests ----------
describe("contract validation", () => {
  test("rejects bad stats with 400 invalid", async () => {
    const bad = { ...stats(), monthly: [1, 2, 3] };
    const res = await request("/api/decks", "POST", { stats: bad });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid");
    expect((await request("/api/decks", "POST", "not json")).status).toBe(400);
    expect((await request("/api/decks", "POST", { stats: { ...stats(), count: -1 } })).status).toBe(400);
  });

  test("oversized bodies are rejected with 413", async () => {
    const res = await request("/api/decks", "POST", { stats: stats(), name: "x".repeat(70_000) });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("too_large");
  });

  test("health no longer uses the spike table and the spike route is gone", async () => {
    const res = await request("/api/health");
    expect(res.status).toBe(200);
    expect((await request("/api/ai-ping")).status).toBe(404);
  });
});

describe("number guard", () => {
  test("strips invented numbers, keeps real ones", async () => {
    const fetchMock = stubGateway(() => toolReply(aiStory()));
    const { deck } = await createDeck();
    const number = deck.story.cards.find((c) => c.ref === "count")!;
    expect(number.headline).toBe("42 books");
    expect(number.body).not.toContain("500");
    expect(number.body).toContain("That is 42 books.");
    expect(deck.story.fallback).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("https://gateway.test/v1/messages");
    const headers = init!.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(String(init!.body));
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.tool_choice).toEqual({ type: "tool", name: "write_story" });
  });

  test("a headline with an invented number gets the template headline", () => {
    const s = stats();
    const raw = aiStory();
    raw.cards[1] = { kind: "number", ref: "count", headline: "999 books", body: "Wow." };
    return import("../server/story.ts").then(({ finalizeStory }) => {
      const out = finalizeStory(raw as Story, s, null);
      expect(out.cards.find((c) => c.ref === "count")!.headline).toBe("42 books");
    });
  });

  test("percentages, rounded values and the year are allowed", () => {
    const allowed = guard.allowedNumbers(stats());
    expect(guard.hasUnknownNumber("31% after 10pm in 2026, 12,340 pages", allowed)).toBe(false);
    expect(guard.hasUnknownNumber("You read 7777 pages", allowed)).true;
    expect(guard.stripUnknownNumbers("Good start. Then 913 happened. 9 days straight!", allowed)).toBe("Good start. 9 days straight!");    // Decimals and initials do not split sentences.
    expect(guard.stripUnknownNumbers("You both love Ursula K. Le Guin and rate books 4.1 on average. Then 913 happened.", { has: (n: number) => n !== 913 } as Set<number>))
      .toBe("You both love Ursula K. Le Guin and rate books 4.1 on average.");
  });

  test("drops cards whose ref does not resolve", async () => {
    stubGateway(() => toolReply(aiStory()));
    const { deck } = await createDeck(stats({ hours: undefined, rating: undefined }));
    expect(deck.story.cards.find((c) => c.ref === "hours")).toBeUndefined();
    expect(deck.story.cards[0]!.kind).toBe("intro");
    expect(deck.story.cards.at(-1)!.kind).toBe("outro");
    expect(deck.story.cards.length).toBeGreaterThanOrEqual(5);
    expect(deck.story.cards.length).toBeLessThanOrEqual(10);
  });

  test("template stories pass their own number guard and the contract", () => {
    for (const domain of ["books", "movies", "fitness", "music", "meetings", "spending", "code", "games", "other"] as const) {
      const s = stats({ domain, hours: Array.from({ length: 24 }, (_, i) => (i === 21 ? 9 : 1)) });
      const story = template.templateStory(s, "Asha");
      const allowed = guard.allowedNumbers(s);
      expect(story.title).toBe(`Asha's 2026 in ${template.DOMAIN_WORD[domain]}`);
      expect(story.cards.length).toBeGreaterThanOrEqual(5);
      expect(story.cards.length).toBeLessThanOrEqual(10);
      expect(story.fallback).toBe(true);
      for (const c of story.cards) {
        expect(guard.hasUnknownNumber(`${c.headline} ${c.body}`, allowed), `${domain}: ${c.headline} / ${c.body}`).toBe(false);
      }
    }
  });
});

describe("connected-account stats", () => {
  const github = () => stats({
    domain: "code", source: "github", unit: { singular: "contribution", plural: "contributions" },
    measure: { name: "commits", unitLabel: "commits", total: 812, max: 40 }, topName: "repos",
    top: [{ label: "wrapped", count: 120, measure: 300 }], rating: undefined, hours: undefined,
    extras: [{ key: "pullRequests", label: "pull requests opened", value: 64, format: "number" }, { key: "topLanguage", label: "your top language", value: "TypeScript", format: "text" }],
  });
  const chess = () => stats({
    domain: "games", source: "chess", unit: { singular: "game", plural: "games" }, measure: undefined, rating: undefined,
    topName: "openings", top: [{ label: "Sicilian Defense", count: 33 }],
    hours: Array.from({ length: 24 }, (_, i) => (i === 21 ? 9 : 1)),
    extras: [{ key: "winRate", label: "win rate", value: 0.55, format: "percent" }, { key: "peakRating", label: "peak rating", value: 1480, format: "number" }],
  });

  test("contract accepts them and templates read well and pass the number guard", () => {
    for (const [s, title] of [[github(), "Your 2026 in Code"], [chess(), "Your 2026 in Chess"]] as const) {
      expect(DeckStats.safeParse(s).success).toBe(true);
      const story = template.templateStory(s, null);
      expect(story.title).toBe(title);
      const allowed = guard.allowedNumbers(s);
      for (const c of story.cards) expect(guard.hasUnknownNumber(`${c.headline} ${c.body}`, allowed), `${c.headline} / ${c.body}`).toBe(false);
    }
    expect(template.templateStory(github(), null).cards.some((c) => c.ref === "measure" && c.headline === "812 commits")).toBe(true);
    expect(template.templateStory(chess(), null).cards.some((c) => c.ref === "measure")).toBe(false);
  });

  test("availableRefs and finalizeStory handle decks with and without a measure", async () => {
    const { availableRefs, finalizeStory } = await import("../server/story.ts");
    expect(availableRefs(github())).toContain("measure");
    expect(availableRefs(chess())).not.toContain("measure");
    const raw = aiStory({ title: "Your 2026 in Chess" });
    raw.cards[1] = { kind: "number", ref: "measure", headline: "Lots of pages", body: "Big." } as never;
    const out = finalizeStory(raw as Story, chess(), null);
    expect(out.cards.find((c) => c.ref === "measure")).toBeUndefined();
    expect(out.cards.length).toBeGreaterThanOrEqual(5);
    expect(finalizeStory(aiStory() as Story, github(), null).cards.length).toBeGreaterThanOrEqual(5);
  });

  test("a chess deck can be created", async () => {
    stubGateway(() => new Response("x", { status: 500 }));
    const { deck } = await createDeck(chess());
    expect(deck.stats.source).toBe("chess");
    expect(deck.story.title).toBe("Your 2026 in Chess");
  });
});

describe("connect", () => {
  const base = "https://api.chess.com/pub/player/magnus";
  const stubChess = () => {
    const mock = vi.fn(async (input: string | URL | Request) => {
      const u = new URL(String(input));
      if (u.pathname === "/pub/player/magnus") return Response.json({ username: "Magnus" });
      if (u.pathname.endsWith("/archives")) return Response.json({ archives: [`${base}/games/2025/03`] });
      if (u.pathname.endsWith("/games/2025/03")) {
        return Response.json({ games: [{ end_time: Date.parse("2025-03-02T10:00:00Z") / 1000, time_class: "blitz", white: { username: "Magnus", rating: 2000, result: "win" }, black: { username: "R", result: "resigned" } }] });
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", mock);
    return mock;
  };
  const connect = (body: unknown, ip?: string) => request("/api/connect", "POST", body, undefined, ip);

  test("returns rows, then serves a repeat from cache without fetching", async () => {
    const mock = stubChess();
    const first = await connect({ provider: "chess", username: " Magnus ", year: 2025 });
    expect(first.status).toBe(200);
    const body = (await first.json()) as ConnectResponse;
    expect(body.cached).toBe(false);
    expect(body.rows).toHaveLength(1);
    expect(body.domain).toBe("games");
    const calls = mock.mock.calls.length;
    const second = await connect({ provider: "chess", username: "MAGNUS", year: 2025 });
    const again = (await second.json()) as ConnectResponse;
    expect(again.cached).toBe(true);
    expect(again.rows).toEqual(body.rows);
    expect(mock.mock.calls.length).toBe(calls);
    // expired cache entries are refetched
    await pool.query("UPDATE connect_cache SET fetched_at = now() - interval '7 hours'");
    expect(((await (await connect({ provider: "chess", username: "magnus", year: 2025 })).json()) as ConnectResponse).cached).toBe(false);
    expect(mock.mock.calls.length).toBeGreaterThan(calls);
  });

  test("unknown user is 404, no games that year is 422 empty, upstream failure is 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const missing = await connect({ provider: "chess", username: "nobody1", year: 2025 });
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe("not_found");
    stubChess();
    const empty = await connect({ provider: "chess", username: "magnus", year: 2023 });
    expect(empty.status).toBe(422);
    expect((await empty.json()).error).toBe("empty");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 })));
    const bad = await connect({ provider: "chess", username: "magnus", year: 2025 });
    expect(bad.status).toBe(502);
    expect((await bad.json()).error).toBe("upstream");
  });

  test("lastfm without a key is 503 not_configured", async () => {
    vi.stubEnv("LASTFM_API_KEY", "");
    const res = await connect({ provider: "lastfm", username: "asha", year: 2025 });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("not_configured");
  });

  test("invalid input is 400", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const body of [
      { provider: "github", username: "-bad", year: 2025 },
      { provider: "github", username: "has space", year: 2025 },
      { provider: "chess", username: "ab", year: 2025 },
      { provider: "nope", username: "abc", year: 2025 },
      { provider: "chess", username: "abc", year: 1999 },
      { provider: "chess", username: "", year: 2025 },
    ]) {
      const res = await connect(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).error).toBe("invalid");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rate limit returns 429 after 15 requests per hour", async () => {
    const ip = "198.51.100.88";
    for (let i = 0; i < 15; i++) expect((await connect({ provider: "chess", username: "ab", year: 2025 }, ip)).status).toBe(400);
    const res = await connect({ provider: "chess", username: "ab", year: 2025 }, ip);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("rate_limited");
  });
});

describe("fallback", () => {
  const cases: [string, () => void][] = [
    ["gateway returns 500", () => stubGateway(() => new Response("boom", { status: 500 }))],
    ["gateway returns invalid tool output", () => stubGateway(() => toolReply({ title: "", cards: [] }))],
    ["gateway times out", () => {
      aiConfig.timeoutMs = 30;
      stubGateway((_b, init) => new Promise<Response>((_res, rej) => {
        init.signal!.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
      }));
    }],
  ];
  for (const [name, setup] of cases) {
    test(`template story when ${name}`, async () => {
      setup();
      const { deck } = await createDeck(stats(), "Asha");
      expect(deck.story.fallback).toBe(true);
      expect(deck.story.title).toBe("Asha's 2026 in Books");
      const { rows } = await pool.query("SELECT ok FROM ai_calls");
      expect(rows).toEqual([{ ok: false }]);
    });
  }

  test("no gateway env uses the template without calling out", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "");
    const fetchMock = stubGateway(() => toolReply(aiStory()));
    const { deck } = await createDeck();
    expect(deck.story.fallback).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.test");
  });

  test("budget guard switches to fallback at the cap", async () => {
    await pool.query("INSERT INTO ai_calls (kind, ok, ms) SELECT 'story', true, 5 FROM generate_series(1, 300)");
    const fetchMock = stubGateway(() => toolReply(aiStory()));
    const { deck } = await createDeck();
    expect(deck.story.fallback).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("just under the cap still uses AI and records the call", async () => {
    await pool.query("INSERT INTO ai_calls (kind, ok, ms) SELECT 'story', true, 5 FROM generate_series(1, 299)");
    stubGateway(() => toolReply(aiStory()));
    const { deck } = await createDeck();
    expect(deck.story.fallback).toBe(false);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM ai_calls");
    expect(rows[0].n).toBe(300);
  });
});

describe("mapping", () => {
  const mapping = (over: object = {}) => ({
    domain: "spending", unit: { singular: "purchase", plural: "purchases" }, date: "Txn Date", label: "Description",
    measure: { column: "Debit", name: "spent", unitLabel: "₹" }, dateFormat: "dmy", confidence: 0.9, note: "Looks like a bank statement", ...over,
  });
  const body = { headers: ["Txn Date", "Description", "Debit"], sample: [["01/02/2026", "Cafe", "120"]] };

  test("accepts a valid mapping, then serves it from cache", async () => {
    const fetchMock = stubGateway(() => toolReply(mapping(), "map_columns"));
    const first = await request("/api/map", "POST", body);
    expect(first.status).toBe(200);
    const json = (await first.json()) as MapResponse;
    expect(json.cached).toBe(false);
    expect(json.mapping.date).toBe("Txn Date");
    // Same headers, different sample values: cache hit, no second gateway call.
    const second = await request("/api/map", "POST", { ...body, sample: [["09/09/2026", "Other", "5"]] });
    expect(((await second.json()) as MapResponse).cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("rejects unknown columns: retries once then 422 unmapped", async () => {
    const fetchMock = stubGateway(() => toolReply(mapping({ date: "Transaction Date" }), "map_columns"));
    const res = await request("/api/map", "POST", body);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("unmapped");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("retry can recover", async () => {
    let n = 0;
    const fetchMock = stubGateway(() => toolReply(n++ === 0 ? mapping({ label: "Desc" }) : mapping(), "map_columns"));
    const res = await request("/api/map", "POST", body);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("gateway failure gives 422 unmapped (user maps by hand)", async () => {
    stubGateway(() => new Response("x", { status: 500 }));
    expect((await request("/api/map", "POST", { ...body, headers: ["A", "B"] })).status).toBe(422);
  });
});

describe("decks", () => {
  test("slug alphabet, GET counts views, delete key checks", async () => {
    stubGateway(() => new Response("x", { status: 500 }));
    const { slug, deleteKey } = await createDeck();
    expect(slug).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{8}$/);
    expect(deleteKey.length).toBeGreaterThanOrEqual(43);

    expect(((await (await request(`/api/decks/${slug}`)).json()) as Deck).slug).toBe(slug);
    await request(`/api/decks/${slug}`);
    const { rows } = await pool.query("SELECT views, delete_key_hash FROM decks WHERE slug = $1", [slug]);
    expect(rows[0].views).toBe(2);
    expect(rows[0].delete_key_hash).not.toBe(deleteKey);

    expect((await request("/api/decks/nope1234")).status).toBe(404);
    expect((await request(`/api/decks/${slug}`, "DELETE")).status).toBe(403);
    expect((await request(`/api/decks/${slug}`, "DELETE", undefined, { "X-Delete-Key": "wrong" })).status).toBe(403);
    expect((await request(`/api/decks/${slug}`)).status).toBe(200);
    expect((await request(`/api/decks/${slug}`, "DELETE", undefined, { "X-Delete-Key": deleteKey })).status).toBe(204);
    expect((await request(`/api/decks/${slug}`)).status).toBe(404);
  });

  test("identical stats are served from the AI cache without a second gateway call", async () => {
    const fetchMock = stubGateway(() => toolReply(aiStory()));
    await createDeck();
    const { deck } = await createDeck();
    expect(deck.story.fallback).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("rate limit returns 429 after 10 decks per hour", async () => {
    stubGateway(() => new Response("x", { status: 500 }));
    const ip = "198.51.100.77";
    for (let i = 0; i < 10; i++) expect((await request("/api/decks", "POST", { stats: stats() }, undefined, ip)).status).toBe(201);
    const res = await request("/api/decks", "POST", { stats: stats() }, undefined, ip);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("rate_limited");
  });
});

describe("compare", () => {
  const verdict = { headline: "Two readers, one obsession", lines: ["Asha wins on books, 42 to 10.", "Rohan finished faster."] };

  test("different domains is 400, unknown deck is 404", async () => {
    stubGateway(() => new Response("x", { status: 500 }));
    const a = await createDeck();
    const b = await createDeck(stats({ domain: "movies" }));
    const res = await request("/api/compare", "POST", { a: a.slug, b: b.slug });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("different_domains");
    expect((await request("/api/compare", "POST", { a: a.slug, b: "zzzzzzzz" })).status).toBe(404);
    expect(CompareRequest.safeParse({ a: "x", b: "y" }).success).toBe(true);
  });

  test("fallback verdict when AI fails (not cached), AI verdict cached by sorted pair", async () => {
    stubGateway(() => new Response("x", { status: 500 }));
    const a = await createDeck(stats(), "Asha");
    const b = await createDeck(stats({ count: 10 }), "Rohan");
    const failed = (await (await request("/api/compare", "POST", { a: a.slug, b: b.slug })).json()) as CompareResponse;
    expect(failed.verdict.fallback).toBe(true);
    expect(failed.cached).toBe(false);

    const fetchMock = stubGateway(() => toolReply(verdict, "write_verdict"));
    const first = (await (await request("/api/compare", "POST", { a: a.slug, b: b.slug })).json()) as CompareResponse;
    expect(first.cached).toBe(false);
    expect(first.verdict.headline).toBe("Two readers, one obsession");
    expect(first.a.slug).toBe(a.slug);
    const second = (await (await request("/api/compare", "POST", { a: b.slug, b: a.slug })).json()) as CompareResponse;
    expect(second.cached).toBe(true);
    expect(second.a.slug).toBe(b.slug);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("verdict numbers are checked against both decks", async () => {
    const a = await createDeck(stats(), "Asha");
    const b = await createDeck(stats({ count: 10 }), "Rohan");
    stubGateway(() => toolReply({ headline: "Close one", lines: ["Asha wins, 42 to 10.", "Invented 777 things.", "Rohan is faster."] }, "write_verdict"));
    const res = (await (await request("/api/compare", "POST", { a: a.slug, b: b.slug })).json()) as CompareResponse;
    expect(res.verdict.lines).toEqual(["Asha wins, 42 to 10.", "Rohan is faster."]);
  });
});

describe("share shell", () => {
  test("deck page gets escaped og tags, others the generic shell", async () => {
    stubGateway(() => toolReply(aiStory({
      title: `Your 2026 in <b>"Books"</b>`,
      persona: { name: `The <script>alert(1)</script> Reader`, line: "Fine." },
    })));
    const { slug } = await createDeck();
    const html = await (await request(`/w/${slug}`)).text();
    expect(html).toContain('property="og:title"');
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;b&gt;");
    expect(await (await request("/w/unknown1")).text()).toContain("<title>Wrapped Anything</title>");
    expect(await (await request("/anything")).text()).toContain('property="og:url"');
  });
});

test("contract: DeckStats schema accepts the fixture", () => {
  expect(DeckStats.safeParse(stats()).success).toBe(true);
});

describe("copy polish", () => {
  test("big bare numbers get thousands separators, years and decimals do not", async () => {
    const { groupDigits } = await import("../server/story.ts");
    expect(groupDigits("Your total came to 726341 INR in 2026")).toBe("Your total came to 726,341 INR in 2026");
    expect(groupDigits("Already 11,230 pages, 4.1 stars, 12345.5 km")).toBe("Already 11,230 pages, 4.1 stars, 12345.5 km");
  });
});

describe("shorten", () => {
  test("keeps whole sentences, otherwise cuts at a word with an ellipsis", async () => {
    const { shorten } = await import("../server/ai.ts");
    expect(shorten("Asha read more books this year. Rohan took longer with each one, and enjoyed it.", 40)).toBe("Asha read more books this year.");
    const cut = shorten("A single very long sentence that keeps going without any full stop at all", 30);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(30);
    expect(shorten("Short.", 30)).toBe("Short.");
  });
});

describe("shorten keeps initials", () => {
  test("does not end a line at an initial", async () => {
    const { shorten } = await import("../server/ai.ts");
    const line = "Rohan and Asha are tied on shared favourites. Both read Ursula K. Le Guin all year and rated her books the highest of anything they finished this year.";
    expect(shorten(line, 80)).toBe("Rohan and Asha are tied on shared favourites.");
  });
});
