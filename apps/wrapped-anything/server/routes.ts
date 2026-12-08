import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { getContext } from "@netlify/server";
import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { ColumnMapping, CompareRequest, ConnectRequest, CreateDeckRequest, MapRequest, Verdict } from "../shared/api.ts";
import type { ApiError, CompareResponse, ConnectResponse, CreateDeckResponse, Deck, MapResponse } from "../shared/api.ts";
import { canonical, getCached, putCache, sha256 } from "./ai.ts";
import { ConnectError, fetchProvider, usernameOk } from "./connect/index.ts";
import { pool } from "./db.ts";
import { aiMapping, makeStory, makeVerdict, mappingProblem } from "./story.ts";

export const api = new Hono();

const statuses: Record<string, 400 | 403 | 404 | 413 | 422 | 429 | 500 | 502 | 503> = {
  invalid: 400, different_domains: 400, forbidden: 403, not_found: 404, too_large: 413,
  unmapped: 422, empty: 422, rate_limited: 429, internal: 500, upstream: 502, not_configured: 503,
};

class ApiProblem extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}
const fail = (code: string, message?: string): never => {
  throw new ApiProblem(code, message);
};

function problem(c: Context, error: string, message?: string) {
  return c.json({ error, ...(message ? { message } : {}) } satisfies ApiError, statuses[error] ?? 500);
}

api.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
api.onError((error, c) => {
  if (error instanceof ApiProblem) return problem(c, error.code, error.message === error.code ? undefined : error.message);
  console.error("Unexpected API failure", error);
  return problem(c, "internal", "Something went wrong");
});

// ---------- limits ----------
const hour = 60 * 60 * 1000;

function requestIp(): string {
  try {
    return getContext().ip ?? "local";
  } catch {
    return "local";
  }
}

function rateLimit(limit: number) {
  const clients = new Map<string, { count: number; expiresAt: number }>();
  let pruneAt = 0;
  return async (c: Context, next: () => Promise<void>) => {
    const ip = requestIp();
    const now = Date.now();
    if (now >= pruneAt) {
      for (const [key, bucket] of clients) if (bucket.expiresAt <= now) clients.delete(key);
      pruneAt = now + hour;
    }
    let bucket = clients.get(ip);
    if (!bucket || bucket.expiresAt <= now) {
      bucket = { count: 0, expiresAt: now + hour };
      clients.set(ip, bucket);
    }
    if (bucket.count >= limit) {
      c.header("Retry-After", String(Math.ceil((bucket.expiresAt - now) / 1000)));
      return problem(c, "rate_limited", "Too many requests. Try again later.");
    }
    bucket.count++;
    await next();
  };
}

const limitBody = bodyLimit({ maxSize: 64 * 1024, onError: (c) => problem(c, "too_large", "Request body is too large (64 KB max)") });

async function readJson<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return fail("invalid", "Body must be valid JSON");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail("invalid", `${issue?.path.join(".") || "body"}: ${issue?.message ?? "invalid"}`);
  }
  return parsed.data;
}

// ---------- decks ----------
const SLUG_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz"; // no 0 o 1 l i
const makeSlug = () => Array.from({ length: 8 }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join("");
const slugOk = (s: string) => /^[a-zA-Z0-9]{1,20}$/.test(s);

interface DeckRow { slug: string; name: string | null; stats: unknown; story: unknown; created_at: Date | string }
const toDeck = (r: DeckRow): Deck => ({
  slug: r.slug,
  name: r.name,
  stats: r.stats as Deck["stats"],
  story: r.story as Deck["story"],
  createdAt: new Date(r.created_at).toISOString(),
});

async function loadDeck(slug: string): Promise<Deck | null> {
  if (!slugOk(slug)) return null;
  const { rows } = await pool.query<DeckRow>("SELECT slug, name, stats, story, created_at FROM decks WHERE slug = $1", [slug]);
  return rows[0] ? toDeck(rows[0]) : null;
}

api.post("/map", rateLimit(20), limitBody, async (c) => {
  const req = await readJson(c, MapRequest);
  const hash = sha256(`map:${canonical(req.headers)}`);
  const hit = await getCached(hash, (v) => {
    const p = ColumnMapping.safeParse(v);
    return p.success && !mappingProblem(p.data, req.headers) ? p.data : null;
  }).catch(() => null);
  if (hit) return c.json({ mapping: hit, cached: true } satisfies MapResponse);
  const mapping = await aiMapping(req);
  if (!mapping) return fail("unmapped", "Could not work out the columns automatically. Pick them by hand.");
  await putCache(hash, "map", mapping).catch((e) => console.error("cache write failed", e));
  return c.json({ mapping, cached: false } satisfies MapResponse);
});

const CONNECT_TTL_HOURS = 6;

api.post("/connect", rateLimit(15), limitBody, async (c) => {
  const req = await readJson(c, ConnectRequest);
  if (!usernameOk(req.provider, req.username)) return fail("invalid", `username: not a valid ${req.provider} username`);
  const username = req.username.toLowerCase();
  const hit = await pool.query<{ result: unknown }>(
    `SELECT result FROM connect_cache
     WHERE provider = $1 AND username = $2 AND year = $3 AND fetched_at > now() - make_interval(hours => $4::int)`,
    [req.provider, username, req.year, CONNECT_TTL_HOURS],
  ).then((r) => r.rows[0]?.result as Omit<ConnectResponse, "cached"> | undefined).catch(() => undefined);
  if (hit) return c.json({ ...hit, cached: true } satisfies ConnectResponse);

  let result: Omit<ConnectResponse, "cached">;
  try {
    result = await fetchProvider(req.provider, username, req.year);
  } catch (error) {
    if (error instanceof ConnectError) return fail(error.code, error.message === error.code ? undefined : error.message);
    console.error("connect failed", req.provider, error);
    return fail("upstream", "Could not fetch that account. Try again in a moment.");
  }
  await pool.query(
    `INSERT INTO connect_cache (provider, username, year, result) VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (provider, username, year) DO UPDATE SET result = EXCLUDED.result, fetched_at = now()`,
    [req.provider, username, req.year, JSON.stringify(result)],
  ).catch((e) => console.error("connect cache write failed", e));
  return c.json({ ...result, cached: false } satisfies ConnectResponse);
});

api.post("/decks", rateLimit(10), limitBody, async (c) => {
  const req = await readJson(c, CreateDeckRequest);
  const name = req.name ? req.name : null;
  const story = await makeStory(req.stats, name);
  const statsHash = sha256(canonical(req.stats));
  const deleteKey = randomBytes(32).toString("base64url");
  const deleteKeyHash = sha256(deleteKey);
  for (let attempt = 0; attempt < 6; attempt++) {
    const slug = makeSlug();
    const { rows } = await pool.query<DeckRow>(
      `INSERT INTO decks (slug, name, domain, source, year, stats, story, stats_hash, delete_key_hash)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
       ON CONFLICT (slug) DO NOTHING
       RETURNING slug, name, stats, story, created_at`,
      [slug, name, req.stats.domain, req.stats.source, req.stats.year, JSON.stringify(req.stats), JSON.stringify(story), statsHash, deleteKeyHash],
    );
    if (rows[0]) return c.json({ slug, deleteKey, deck: toDeck(rows[0]) } satisfies CreateDeckResponse, 201);
  }
  return fail("internal", "Could not allocate a share link");
});

api.get("/decks/:slug", async (c) => {
  const slug = c.req.param("slug");
  if (!slugOk(slug)) return fail("not_found");
  const { rows } = await pool.query<DeckRow>(
    "UPDATE decks SET views = views + 1 WHERE slug = $1 RETURNING slug, name, stats, story, created_at", [slug],
  );
  if (!rows[0]) return fail("not_found");
  return c.json(toDeck(rows[0]));
});

api.delete("/decks/:slug", async (c) => {
  const slug = c.req.param("slug");
  if (!slugOk(slug)) return fail("not_found");
  const { rows } = await pool.query<{ delete_key_hash: string }>("SELECT delete_key_hash FROM decks WHERE slug = $1", [slug]);
  if (!rows[0]) return fail("not_found");
  const given = Buffer.from(sha256(c.req.header("x-delete-key") ?? ""));
  const stored = Buffer.from(rows[0].delete_key_hash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) return fail("forbidden", "Wrong delete key");
  await pool.query("DELETE FROM decks WHERE slug = $1", [slug]);
  await pool.query("DELETE FROM comparisons WHERE a_slug = $1 OR b_slug = $1", [slug]);
  return c.body(null, 204);
});

api.post("/compare", rateLimit(20), limitBody, async (c) => {
  const req = await readJson(c, CompareRequest);
  if (req.a === req.b) return fail("invalid", "Pick two different decks");
  const [a, b] = await Promise.all([loadDeck(req.a), loadDeck(req.b)]);
  if (!a || !b) return fail("not_found", "Deck not found");
  if (a.stats.domain !== b.stats.domain) return fail("different_domains", "These decks are about different things");
  const [first, second] = [a.slug, b.slug].sort();
  const { rows } = await pool.query<{ verdict: unknown }>(
    "SELECT verdict FROM comparisons WHERE a_slug = $1 AND b_slug = $2", [first, second],
  );
  const cachedVerdict = rows[0] ? Verdict.safeParse(rows[0].verdict) : null;
  if (cachedVerdict?.success) {
    return c.json({ a, b, verdict: cachedVerdict.data, cached: true } satisfies CompareResponse);
  }
  const verdict = await makeVerdict(a, b);
  if (!verdict.fallback) {
    await pool.query(
      `INSERT INTO comparisons (a_slug, b_slug, verdict) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (a_slug, b_slug) DO UPDATE SET verdict = EXCLUDED.verdict`,
      [first, second, JSON.stringify(verdict)],
    );
  }
  return c.json({ a, b, verdict, cached: false } satisfies CompareResponse);
});

