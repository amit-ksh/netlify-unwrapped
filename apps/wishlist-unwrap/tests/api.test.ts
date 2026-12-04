import { NetlifyDB } from "@netlify/database-dev";
import type { Hono } from "hono";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { GIVER_HEADER, OWNER_HEADER } from "../shared/api.ts";
import type { CreateListResponse, ItemBase } from "../shared/api.ts";

const database = new NetlifyDB();
const visitor = vi.hoisted(() => ({ ip: "192.0.2.1" }));
vi.mock("@netlify/server", () => ({ getContext: () => visitor }));
vi.mock("../netlify/server/spa-shell.ts", () => ({
  spaShell: `<!doctype html><html><head>
    <title>Wishlist Unwrap</title>
    <meta name="description" content="Share a wishlist" />
    <meta content='/og-image.png?v=1&amp;size=2' property='og:image' />
    <meta property="og:title" content="Wishlist Unwrap" />
  </head><body><div id="root"></div></body></html>`,
}));
let app: Hono;

beforeAll(async () => {
  vi.stubEnv("NETLIFY_DB_URL", await database.start());
  vi.stubEnv("NETLIFY_DB_DRIVER", "server");
  vi.stubEnv("NETLIFY_DEV", "true");
  await database.applyMigrations("netlify/database/migrations");
  app = (await import("../netlify/server/index.ts")).default;
}, 30_000);

afterAll(async () => {
  if (app) await (await import("../server/db.ts")).pool.end();
  await database.stop();
  vi.unstubAllEnvs();
});

function request(path: string, method = "GET", payload?: unknown, headers?: HeadersInit) {
  const requestHeaders = new Headers(headers);
  if (payload !== undefined) requestHeaders.set("Content-Type", "application/json");
  return app.request(`/api${path}`, { method, headers: requestHeaders, body: JSON.stringify(payload) });
}

async function createList(title = "Holiday wishlist", ownerName = "Riya") {
  const response = await request("/lists", "POST", {
    title,
    ownerName,
    unwrapAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  expect(response.status).toBe(201);
  const { slug, ownerKey } = await response.json() as CreateListResponse;
  return { path: `/lists/${slug}`, slug, owner: { [OWNER_HEADER]: ownerKey } };
}

async function addItem(path: string, owner: HeadersInit, title = "A book") {
  const response = await request(`${path}/items`, "POST", { title }, owner);
  expect(response.status).toBe(201);
  return await response.json() as ItemBase;
}

test("serves escaped share metadata without unwrapping the list", async () => {
  const { slug } = await createList('<script>"x"', "Riya & O'Neil");
  await database.query("UPDATE lists SET unwrap_at = now() - interval '1 second' WHERE slug = $1", [slug]);
  const response = await app.request(`https://gifts.example/l/${slug}?a=1&b=2`);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("public, max-age=60");
  const html = await response.text();
  expect(html).toContain("<title>&lt;script&gt;&quot;x&quot; · Wishlist Unwrap</title>");
  expect(html).not.toContain('<script>"x"');
  expect(html).not.toContain('content="Share a wishlist"');
  expect(html).toContain('content="&lt;script&gt;&quot;x&quot;"');
  expect(html.match(/Claim a gift from Riya &amp; O&#39;Neil&#39;s wishlist/g)).toHaveLength(2);
  expect(html).toContain(`content="https://gifts.example/l/${slug}?a=1&amp;b=2"`);
  expect(html).toContain('content="https://gifts.example/og-image.png"');
  expect(html.split("</head>")[0]).toContain('<meta name="twitter:card" content="summary_large_image">');
  const { rows } = await database.query("SELECT unwrapped_at FROM lists WHERE slug = $1", [slug]);
  expect(rows[0]).toEqual({ unwrapped_at: null });
});

test("serves the generic shell for an unknown slug and a database error", async () => {
  const url = "https://gifts.example/l/missing";
  const generic = await app.request("https://gifts.example/");
  const genericHtml = await generic.text();
  const missing = await app.request(url);
  expect(missing.status).toBe(200);
  expect(missing.headers.get("cache-control")).toBe("public, max-age=60");
  expect(await missing.text()).toBe(genericHtml);
  expect(genericHtml).toContain("<title>Wishlist Unwrap</title>");
  expect(genericHtml).toContain('content="https://gifts.example/og-image.png?v=1&amp;size=2"');

  const { pool } = await import("../server/db.ts");
  const query = vi.spyOn(pool, "query").mockRejectedValueOnce(new Error("Database unavailable"));
  try {
    const failed = await app.request(url);
    expect(failed.status).toBe(200);
    expect(await failed.text()).toBe(genericHtml);
  } finally {
    query.mockRestore();
  }

  const missingApi = await request("/lists/missing");
  expect(missingApi.status).toBe(404);
  expect(missingApi.headers.get("cache-control")).toBe("no-store");
  expect(await missingApi.json()).toMatchObject({ error: "not_found" });
});

test("polls and connects without issuing a row-locking SELECT", async () => {
  const { path, owner } = await createList();
  const { pool } = await import("../server/db.ts");
  const client = await pool.connect();
  const query = vi.spyOn(client, "query");
  client.release();
  try {
    expect((await request(path)).status).toBe(200);
    expect((await request(`${path}/manage`, "GET", undefined, owner)).status).toBe(200);
    const stream = await request(`${path}/events`);
    await stream.body!.cancel();
    expect(stream.status).toBe(200);
    expect(query.mock.calls.length).toBeGreaterThan(0);
    expect(query.mock.calls.map(([statement]) => statement).join("\n")).not.toMatch(/FOR UPDATE/i);
  } finally {
    query.mockRestore();
  }
});

test("publishes one automatic unwrap across concurrent polls and subscriptions", async () => {
  const { path, slug, owner } = await createList();
  const stream = await request(`${path}/events`);
  const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
  try {
    await reader.read();
    await database.query("UPDATE lists SET unwrap_at = now() - interval '1 second' WHERE slug = $1", [slug]);
    const [poll, anotherPoll, subscription] = await Promise.all([
      request(path), request(path), request(`${path}/events`),
    ]);
    await subscription.body!.cancel();
    expect((await poll.json()).list.status).toBe("unwrapped");
    expect((await anotherPoll.json()).list.status).toBe("unwrapped");
    expect((await reader.read()).value).toBe('event: unwrapped\ndata: {"type":"unwrapped"}\n\n');
    const item = await addItem(path, owner);
    expect((await reader.read()).value).toContain(`event: item_added\ndata: ${JSON.stringify({ type: "item_added", item })}`);
  } finally {
    await reader.cancel();
  }
});

test("keeps claims secret and accepts one of 20 simultaneous claims", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner);
  const claimPath = `/items/${item.id}/claim`;
  const claim = { giverName: "Mira", message: "Happy holidays!" };

  expect((await request(`${path}/manage`)).status).toBe(401);
  const responses = await Promise.all(Array.from({ length: 20 }, () => request(claimPath, "POST", claim)));
  expect(responses.map(({ status }) => status).sort()).toEqual([200, ...Array(19).fill(409)]);
  const { giverToken } = await responses.find(({ status }) => status === 200)!.json();
  const giver = { [GIVER_HEADER]: giverToken };

  const manage = await (await request(`${path}/manage`, "GET", undefined, owner)).json();
  expect(manage.list.status).toBe("open");
  expect(manage.items).toEqual([item]);
  const publicView = await (await request(path)).json();
  expect(publicView.items).toEqual([{ ...item, claimed: true, mine: false, removed: false }]);
  const giverView = await (await request(path, "GET", undefined, giver)).json();
  expect(giverView.items).toEqual([{ ...item, claimed: true, mine: true, removed: false }]);

  const unwrapped = await (await request(`${path}/unwrap`, "POST", undefined, owner)).json();
  expect(unwrapped.list.status).toBe("unwrapped");
  expect(unwrapped.items).toEqual([{ ...item, gift: claim }]);
  expect((await request(claimPath, "POST", claim)).status).toBe(423);
  expect((await request(claimPath, "DELETE", undefined, giver)).status).toBe(423);
});

test("patches items, preserves one giver identity, and hides removed items from other givers", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner);
  const other = await addItem(path, owner, "Sketchbook");
  const itemPath = `/items/${item.id}`;
  const { owner: stranger } = await createList();
  expect((await request(itemPath, "PATCH", { title: "A novel" }, stranger)).status).toBe(401);
  const updated = await (await request(itemPath, "PATCH", { title: "A novel", note: null, position: 2 }, owner)).json();
  expect(updated).toEqual({ ...item, title: "A novel", position: 2 });

  const claim = { giverName: "Ari" };
  const { giverToken } = await (await request(`${itemPath}/claim`, "POST", claim)).json();
  const giver = { [GIVER_HEADER]: giverToken };
  const anotherClaim = await (await request(`/items/${other.id}/claim`, "POST", claim, giver)).json();
  expect(anotherClaim.giverToken).toBe(giverToken);
  expect((await request(`${itemPath}/claim`, "DELETE")).status).toBe(401);
  expect((await request(itemPath, "DELETE", undefined, owner)).status).toBe(204);
  expect((await (await request(path)).json()).items).toHaveLength(1);
  expect((await (await request(path, "GET", undefined, giver)).json()).items).toEqual([
    { ...other, claimed: true, mine: true, removed: false },
    { ...updated, claimed: true, mine: true, removed: true },
  ]);
  expect((await request(`${itemPath}/claim`, "DELETE", undefined, giver)).status).toBe(204);
  expect((await request(`${itemPath}/claim`, "POST", claim, giver)).status).toBe(404);
});

test("closes claiming at the scheduled time and persists the automatic unwrap", async () => {
  const { path, slug, owner } = await createList();
  const item = await addItem(path, owner);
  const claimPath = `/items/${item.id}/claim`;
  const { giverToken } = await (await request(claimPath, "POST", { giverName: "Mira" })).json();
  await database.query("UPDATE lists SET unwrap_at = now() - interval '1 second' WHERE slug = $1", [slug]);

  expect((await request(claimPath, "DELETE", undefined, { [GIVER_HEADER]: giverToken })).status).toBe(423);
  const view = await (await request(`${path}/manage`, "GET", undefined, owner)).json();
  expect(view.list.status).toBe("unwrapped");
  expect(view.items[0].gift).toEqual({ giverName: "Mira", message: null });
  const { rows } = await database.query<{ unwrapped_at: Date }>("SELECT unwrapped_at FROM lists WHERE slug = $1", [slug]);
  expect(rows[0]?.unwrapped_at).toBeTruthy();
});

test("orders a claim racing with manual unwrap", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner);
  const [claim, unwrap] = await Promise.all([
    request(`/items/${item.id}/claim`, "POST", { giverName: "Ravi" }),
    request(`${path}/unwrap`, "POST", undefined, owner),
  ]);
  expect([200, 423]).toContain(claim.status);
  expect(unwrap.status).toBe(200);
  expect((await unwrap.json()).items[0].gift).toEqual(claim.ok ? { giverName: "Ravi", message: null } : null);
});

test("sends public SSE messages without giver identity or the gift note", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  try {
    const stream = await request(`${path}/events`);
    const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
    try {
      expect(stream.headers.get("content-type")).toContain("text/event-stream");
      expect(stream.headers.get("x-accel-buffering")).toBe("no");
      expect((await reader.read()).value).toBe(": connected\n\n");
      vi.advanceTimersByTime(25_000);
      expect((await reader.read()).value).toBe(": ping\n\n");
      expect((await request(`/items/${item.id}/claim`, "POST", { giverName: "Mira", message: "Secret gift" })).status).toBe(200);
      const { value } = await reader.read();
      expect(value).toBe(`event: claimed\ndata: ${JSON.stringify({ type: "claimed", itemId: item.id })}\n\n`);
    } finally {
      await reader.cancel();
    }
  } finally {
    vi.useRealTimers();
  }
});

test("creates a fresh demo and validates owner-only previews", async () => {
  const response = await request("/demo", "POST");
  expect(response.status).toBe(201);
  const { slug, ownerKey } = await response.json();
  const owner = { [OWNER_HEADER]: ownerKey };
  const view = await (await request(`/lists/${slug}/manage`, "GET", undefined, owner)).json();
  expect(view.list).toMatchObject({ ownerName: "Riya", status: "unwrapped" });
  expect(view.items).toHaveLength(6);
  expect(view.items.filter((item: { gift: unknown }) => item.gift)).toHaveLength(5);
  expect(view.items.filter((item: ItemBase) => item.note)).toHaveLength(3);
  for (const item of view.items) expect(item.priceText).toMatch(/^₹\d+(?:,\d{3})?$/);
  expect((await request("/preview", "POST", { slug, url: "https://example.com" })).status).toBe(401);
  expect((await request("/preview", "POST", { slug, url: "http://127.0.0.1" }, owner)).status).toBe(422);
  expect((await request("/preview", "POST", { slug, url: "file:///private" }, owner)).status).toBe(400);
});

test("limits list creation by visitor IP and returns JSON for missing API endpoints", async () => {
  visitor.ip = "192.0.2.2";
  for (let count = 0; count < 10; count++) await createList();
  const limited = await request("/demo", "POST", undefined, { "X-Forwarded-For": "192.0.2.3" });
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(await limited.json()).toMatchObject({ error: "rate_limited" });

  visitor.ip = "192.0.2.3";
  await createList();
  const missing = await request("/unknown", "POST");
  expect(missing.status).toBe(404);
  expect(await missing.json()).toMatchObject({ error: "not_found" });
});
