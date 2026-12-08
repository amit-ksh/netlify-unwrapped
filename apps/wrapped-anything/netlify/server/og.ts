// Share images: GET /og/:slug.png and GET /og/c/:a/:b.png (also under /api/og). Rendered with
// resvg-wasm from an SVG, cached in Netlify Blobs. Any failure falls back to the generic /og.png,
// because a crawler needs an image either way.
import { getStore } from "@netlify/blobs";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { Hono } from "hono";
import { DeckStats, Story, Verdict } from "../../shared/api.ts";
import { pool } from "../../server/db.ts";
import { compareSvg, deckSvg, OG_WIDTH } from "../../server/ogSvg.ts";
import type { OgDeck } from "../../server/ogSvg.ts";
import { JOST_MEDIUM_BASE64, JOST_REGULAR_BASE64, RESVG_WASM_BASE64 } from "./og-assets.ts";

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
let ready: Promise<void> | undefined;
/** Initialise the wasm once per process; a failed attempt is retried on the next request. */
function init(): Promise<void> {
  ready ??= initWasm(bytes(RESVG_WASM_BASE64)).catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

export async function renderPng(svg: string): Promise<Uint8Array> {
  await init();
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: OG_WIDTH },
    font: { fontBuffers: [bytes(JOST_REGULAR_BASE64), bytes(JOST_MEDIUM_BASE64)], defaultFontFamily: "Jost", loadSystemFonts: false },
  });
  const image = resvg.render();
  try {
    return image.asPng();
  } finally {
    image.free();
    resvg.free();
  }
}

// ---------- cache (Netlify Blobs; every failure just means "no cache") ----------
const CACHE_MS = 1500;
const timeboxed = <T>(work: Promise<T>): Promise<T | undefined> =>
  Promise.race([work, new Promise<undefined>((resolve) => { setTimeout(() => resolve(undefined), CACHE_MS).unref?.(); })]).catch(() => undefined);

async function cacheGet(key: string): Promise<Uint8Array | undefined> {
  const data = await timeboxed((async () => getStore("og-images").get(key, { type: "arrayBuffer" }))());
  return data ? new Uint8Array(data) : undefined;
}
async function cachePut(key: string, png: Uint8Array): Promise<void> {
  const copy = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer;
  await timeboxed((async () => getStore("og-images").set(key, copy))());
}

// ---------- data ----------
const slugOk = (s: string) => /^[a-zA-Z0-9]{1,20}$/.test(s);

async function loadDeck(slug: string): Promise<OgDeck | null> {
  if (!slugOk(slug)) return null;
  const { rows } = await pool.query<{ name: string | null; stats: unknown; story: unknown }>("SELECT name, stats, story FROM decks WHERE slug = $1", [slug]);
  const row = rows[0];
  if (!row) return null;
  const stats = DeckStats.safeParse(row.stats);
  const story = Story.safeParse(row.story);
  if (!stats.success || !story.success) return null;
  return { slug, name: row.name, title: story.data.title, persona: story.data.persona.name, stats: stats.data };
}

async function cachedHeadline(a: string, b: string): Promise<string | null> {
  const [x, y] = [a, b].sort();
  const { rows } = await pool.query<{ verdict: unknown }>("SELECT verdict FROM comparisons WHERE a_slug = $1 AND b_slug = $2", [x, y]);
  const verdict = rows[0] ? Verdict.safeParse(rows[0].verdict) : null;
  return verdict?.success ? verdict.data.headline : null;
}

// ---------- routes ----------
const png = (data: Uint8Array) =>
  new Response(data as BodyInit, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400, s-maxage=604800" } });
const fallback = (c: { redirect: (url: string, status: 302) => Response }) => c.redirect("/og.png", 302);
const stem = (file: string) => (file.endsWith(".png") ? file.slice(0, -4) : null);

export const ogRoutes = new Hono();

for (const prefix of ["/og", "/api/og"]) {
  ogRoutes.get(`${prefix}/c/:a/:file`, async (c) => {
    try {
      const a = c.req.param("a");
      const b = stem(c.req.param("file"));
      if (!b) return fallback(c);
      const [da, db] = await Promise.all([loadDeck(a), loadDeck(b)]);
      if (!da || !db || da.stats.domain !== db.stats.domain) return fallback(c);
      const key = `c-${a}-${b}-v1`;
      const hit = await cacheGet(key);
      if (hit) return png(hit);
      const headline = await cachedHeadline(a, b);
      const out = await renderPng(compareSvg(da, db, headline));
      if (headline) await cachePut(key, out); // without a verdict the image would be frozen without its headline
      return png(out);
    } catch (error) {
      console.error("compare og image failed", error);
      return fallback(c);
    }
  });

  ogRoutes.get(`${prefix}/:file`, async (c) => {
    try {
      const slug = stem(c.req.param("file"));
      const deck = slug ? await loadDeck(slug) : null;
      if (!slug || !deck) return fallback(c);
      const key = `${slug}-v1`;
      const hit = await cacheGet(key);
      if (hit) return png(hit);
      const out = await renderPng(deckSvg(deck));
      await cachePut(key, out);
      return png(out);
    } catch (error) {
      console.error("og image failed", error);
      return fallback(c);
    }
  });
}
