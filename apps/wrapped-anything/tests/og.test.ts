import { AsyncLocalStorage } from "node:async_hooks";
import { NetlifyDB } from "@netlify/database-dev";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { DeckStats, Story } from "../shared/api.ts";

const database = new NetlifyDB();
const clientIp = new AsyncLocalStorage<string>();
vi.mock("@netlify/server", () => ({ getContext: () => ({ ip: clientIp.getStore() ?? "192.0.2.9", url: new URL("https://wrapped-anything.netlify.app/") }) }));
// A shell with the generic tags in both attribute orders, a ">" inside a value, and a duplicate.
vi.mock("../netlify/server/spa-shell.ts", () => ({
  spaShell: `<!doctype html><html><head><meta charset="UTF-8" /><title>Wrapped Anything · Your year, unwrapped</title>
<meta name="description" content="a > b generic" />
<meta property="og:title" content="Generic" />
<meta content="Generic desc" property="og:description" />
<meta property="og:image" content="https://wrapped-anything.netlify.app/og.png" />
<meta property="og:image" content="https://example.com/duplicate.png" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:image" content="https://wrapped-anything.netlify.app/og.png" />
<meta name="theme-color" content="#f8f6f1" /></head><body><div id="root"></div></body></html>`,
}));

// Netlify Blobs stand-in: absent (throws like outside Netlify) unless a test enables it.
const blobs = vi.hoisted(() => ({ enabled: false, store: new Map<string, ArrayBuffer>(), sets: 0 }));
vi.mock("@netlify/blobs", () => ({
  getStore: () => ({
    get: async (key: string) => { if (!blobs.enabled) throw new Error("no blobs environment"); return blobs.store.get(key) ?? null; },
    set: async (key: string, value: ArrayBuffer) => { if (!blobs.enabled) throw new Error("no blobs environment"); blobs.sets++; blobs.store.set(key, value); },
  }),
}));

let app: Hono;
let pool: { query: (s: string, v?: unknown[]) => Promise<{ rows: any[] }>; end(): Promise<void> };

beforeAll(async () => {
  vi.stubEnv("NETLIFY_DB_URL", await database.start());
  vi.stubEnv("NETLIFY_DB_DRIVER", "server");
  vi.stubEnv("NETLIFY_DEV", "true");
  await database.applyMigrations("netlify/database/migrations");
  app = (await import("../netlify/server/index.ts")).default;
  pool = (await import("../server/db.ts")).pool;
}, 30_000);
afterAll(async () => {
  if (pool) await pool.end();
  await database.stop();
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  blobs.enabled = false;
  blobs.store.clear();
  blobs.sets = 0;
  await pool.query("DELETE FROM comparisons");
});

function stats(over: Partial<DeckStats> = {}): DeckStats {
  return {
    domain: "books", source: "goodreads", year: 2026, unit: { singular: "book", plural: "books" }, count: 56, activeDays: 30,
    monthly: Array(12).fill(4), weekday: Array(7).fill(8),
    longestStreak: { days: 9, start: "2026-03-03", end: "2026-03-11" }, longestGap: { days: 21, start: "2026-08-01", end: "2026-08-21" },
    busiestDay: { date: "2026-07-04", count: 3, labels: ["Dune"] }, top: [{ label: "Le Guin", count: 5 }], highlights: [], extras: [],
    ...over,
  } as DeckStats;
}
function story(title: string, persona = "The Steady Page-Turner", line = "Saturdays belong to the couch."): Story {
  const card = { kind: "intro", headline: "Hi", body: "There." } as const;
  return { title, persona: { name: persona, line }, cards: [card, card, card, card, { kind: "outro", headline: "Bye", body: "Bye." }], fallback: true } as Story;
}
async function seed(slug: string, name: string | null, s: Story, st = stats()) {
  await pool.query(
    "INSERT INTO decks (slug, name, domain, source, year, stats, story, stats_hash, delete_key_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (slug) DO NOTHING",
    [slug, name, st.domain, st.source, st.year, JSON.stringify(st), JSON.stringify(s), `h${slug}`, "x"],
  );
}
const get = (path: string) => clientIp.run("192.0.2.9", () => app.request(path));
const count = (html: string, key: string) => (html.match(/<meta\b[^>]*>/gi) ?? []).filter((t) => new RegExp(`(?:property|name)=["']${key}["']`).test(t)).length;
const content = (html: string, key: string) => {
  const tag = (html.match(/<meta\b[^>]*>/gi) ?? []).find((t) => new RegExp(`(?:property|name)=["']${key}["']`).test(t))!;
  return /content="([^"]*)"/.exec(tag)![1]!;
};
const isPng = (b: Uint8Array) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);

describe("share meta", () => {
  test("deck page replaces every default tag exactly once", async () => {
    await seed("metaDeck1", "Priya", story("Priya's 2026 in Books"));
    const html = await (await get("/w/metaDeck1")).text();
    for (const key of ["description", "og:title", "og:description", "og:image", "og:image:width", "og:image:height", "og:image:alt", "og:url", "og:type", "og:site_name",
      "twitter:card", "twitter:title", "twitter:description", "twitter:image", "twitter:image:alt", "theme-color"]) {
      expect(count(html, key), key).toBe(1);
    }
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain("<title>Priya&#39;s 2026 in Books · Wrapped Anything</title>");
    expect(content(html, "og:title")).toBe("Priya&#39;s 2026 in Books");
    expect(content(html, "og:description")).toBe("The Steady Page-Turner — Saturdays belong to the couch.");
    expect(content(html, "og:image")).toBe("https://wrapped-anything.netlify.app/og/metaDeck1.png");
    expect(content(html, "twitter:image")).toBe("https://wrapped-anything.netlify.app/og/metaDeck1.png");
    expect(content(html, "og:image:width")).toBe("1200");
    expect(content(html, "og:image:height")).toBe("630");
    expect(content(html, "og:url")).toBe("https://wrapped-anything.netlify.app/w/metaDeck1");
    expect(content(html, "twitter:card")).toBe("summary_large_image");
    expect(content(html, "og:image:alt")).toContain("The Steady Page-Turner");
  });

  test("user text is escaped and the description is trimmed", async () => {
    await seed("metaEsc1", "A", story(`Your 2026 in <b>"Books"</b>`, `The <script>alert(1)</script> Reader`, "x".repeat(150)));
    const html = await (await get("/w/metaEsc1")).text();
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<b>");
    expect(content(html, "og:title")).toBe("Your 2026 in &lt;b&gt;&quot;Books&quot;&lt;/b&gt;");
    expect(content(html, "og:description").length).toBeLessThanOrEqual(160 + 40); // entities add length
    expect(content(html, "og:description")).toContain("…");
  });

  test("compare page uses the compare image, names and the cached verdict", async () => {
    await seed("cmpA1", "Asha", story("Asha's 2026 in Books"));
    await seed("cmpB1", "Rohan", story("Rohan's 2026 in Books", "The Weekend Binger"));
    await pool.query("INSERT INTO comparisons (a_slug, b_slug, verdict) VALUES ($1,$2,$3)", ["cmpA1", "cmpB1", JSON.stringify({ headline: "Two readers, one shelf", lines: ["a", "b"], fallback: false })]);
    const html = await (await get("/c/cmpB1/cmpA1")).text();
    for (const key of ["og:title", "og:description", "og:image", "twitter:title", "twitter:image", "twitter:card", "og:url"]) expect(count(html, key), key).toBe(1);
    expect(content(html, "og:title")).toBe("Rohan vs Asha");
    expect(content(html, "og:description")).toBe("Two readers, one shelf");
    expect(content(html, "og:image")).toBe("https://wrapped-anything.netlify.app/og/c/cmpB1/cmpA1.png");
  });

  test("unknown decks and other pages keep one generic tag each", async () => {
    const unknown = await (await get("/w/nope1")).text();
    expect(unknown).toContain("<title>Wrapped Anything</title>");
    expect(count(unknown, "og:title")).toBe(1);
    expect(content(unknown, "og:image")).toBe("https://wrapped-anything.netlify.app/og.png");
    const home = await (await get("/anything")).text();
    for (const key of ["og:title", "og:image", "twitter:card", "twitter:image"]) expect(count(home, key), key).toBe(1);
  });
});

describe("og images", () => {
  test("deck image is a PNG with long-lived cache headers", async () => {
    await seed("ogDeck1", "Priya", story("Priya's 2026 in Books"));
    for (const path of ["/og/ogDeck1.png", "/api/og/ogDeck1.png"]) {
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("cache-control")).toBe("public, max-age=86400, s-maxage=604800");
      const body = new Uint8Array(await res.arrayBuffer());
      expect(isPng(body)).toBe(true);
      expect(body.length).toBeGreaterThan(10_000);
    }
  });

  test("works for every domain, hostile and very long text", { timeout: 60_000 }, async () => {
    const hostile = `</text><script>"&'${"W".repeat(300)}`;
    for (const domain of ["books", "movies", "fitness", "music", "meetings", "spending", "code", "games", "other"] as const) {
      const slug = `dom${domain}`;
      await seed(slug, hostile, story(hostile.slice(0, 60), hostile.slice(0, 40)), stats({ domain, measure: { name: "km", unitLabel: "km", total: 12_345_678 }, count: 987_654 }));
      const res = await get(`/og/${slug}.png`);
      expect(res.headers.get("content-type"), domain).toBe("image/png");
      expect(isPng(new Uint8Array(await res.arrayBuffer()))).toBe(true);
    }
  });

  test("unknown or malformed slugs redirect to the generic image", async () => {
    for (const path of ["/og/missing1.png", "/og/missing1", "/og/bad$slug.png", "/og/c/missing1/missing2.png", "/api/og/missing1.png"]) {
      const res = await get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers.get("location")).toBe("/og.png");
    }
  });

  test("compare image renders with and without a cached verdict; mismatched domains redirect", async () => {
    await seed("ogCmpA", "Asha", story("Asha's 2026 in Books"));
    await seed("ogCmpB", "Rohan", story("Rohan's 2026 in Books"), stats({ count: 10 }));
    await seed("ogCmpC", "Mo", story("Mo's 2026 in Code"), stats({ domain: "code" }));
    blobs.enabled = true;
    let res = await get("/og/c/ogCmpA/ogCmpB.png");
    expect(isPng(new Uint8Array(await res.arrayBuffer()))).toBe(true);
    expect(blobs.sets).toBe(0); // no verdict yet: not cached, so the headline can appear later
    await pool.query("INSERT INTO comparisons (a_slug, b_slug, verdict) VALUES ($1,$2,$3)", ["ogCmpA", "ogCmpB", JSON.stringify({ headline: "Two readers, one shelf", lines: ["a", "b"], fallback: false })]);
    res = await get("/og/c/ogCmpA/ogCmpB.png");
    expect(isPng(new Uint8Array(await res.arrayBuffer()))).toBe(true);
    expect([...blobs.store.keys()]).toEqual(["c-ogCmpA-ogCmpB-v1"]);
    expect((await get("/og/c/ogCmpA/ogCmpC.png")).status).toBe(302);
  });

  test("Blobs absent still renders; Blobs present caches under og-images key and serves the hit", async () => {
    await seed("ogBlob1", "Priya", story("Priya's 2026 in Books"));
    expect(isPng(new Uint8Array(await (await get("/og/ogBlob1.png")).arrayBuffer()))).toBe(true);
    blobs.enabled = true;
    await get("/og/ogBlob1.png");
    expect(blobs.sets).toBe(1);
    expect(blobs.store.has("ogBlob1-v1")).toBe(true);
    blobs.store.set("ogBlob1-v1", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).buffer);
    const hit = new Uint8Array(await (await get("/og/ogBlob1.png")).arrayBuffer());
    expect([...hit]).toEqual([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    expect(blobs.sets).toBe(1);
  });
});

describe("svg helpers", () => {
  test("wrap and clip truncate with an ellipsis and never exceed the line count", async () => {
    const { wrap, clip, xml, deckSvg } = await import("../server/ogSvg.ts");
    const lines = wrap("Magnus and the Very Long Year of Absolutely Relentless Chess Games Everywhere", 24, 2);
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.length <= 24)).toBe(true);
    expect(lines[1]!.endsWith("…")).toBe(true);
    expect(wrap("Supercalifragilisticexpialidocious".repeat(3), 20, 2).every((l) => l.length <= 20)).toBe(true);
    expect(clip("short", 10)).toBe("short");
    expect(xml(`a<b>&"'\u0008`)).toBe("a&lt;b&gt;&amp;&quot;&#39;");
    const svg = deckSvg({ slug: "s", name: null, title: "<x>", persona: "</text>", stats: stats() });
    expect(svg).not.toContain("<x>");
    expect(svg).not.toContain("</text></text>");
  });
});
