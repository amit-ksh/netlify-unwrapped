import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { NetlifyDB } from "@netlify/database-dev";
import type { Hono } from "hono";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GIVER_HEADER, IMAGE_MAX_BYTES, OWNER_HEADER } from "../shared/api.ts";
import type { AddItemRequest, ClaimResponse, CreateListResponse, ItemBase, OwnerListView, UploadImageResponse } from "../shared/api.ts";
import type { ImageStore } from "../server/images.ts";

const database = new NetlifyDB();
const clientIp = new AsyncLocalStorage<string>();
let visitorIp = "192.0.2.100";
let visitorNumber = 100;
vi.mock("@netlify/server", () => ({ getContext: () => ({ ip: clientIp.getStore() ?? visitorIp }) }));
vi.mock("../netlify/server/spa-shell.ts", () => ({
  spaShell: `<!doctype html><html><head>
    <title>Wishlist Unwrap</title>
    <meta name="description" content="Share a wishlist" />
    <meta content='/og-image.png?v=1&amp;size=2' property='og:image' />
    <meta property="og:title" content="Wishlist Unwrap" />
  </head><body><div id="root"></div></body></html>`,
}));
let app: Hono;
beforeEach(() => {
  visitorIp = `192.0.2.${++visitorNumber}`;
});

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

function request(path: string, method = "GET", payload?: unknown, headers?: HeadersInit, ip = visitorIp) {
  const requestHeaders = new Headers(headers);
  if (payload !== undefined) requestHeaders.set("Content-Type", "application/json");
  return clientIp.run(ip, () => app.request(`/api${path}`, { method, headers: requestHeaders, body: JSON.stringify(payload) }));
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

async function addItem(path: string, owner: HeadersInit, item: AddItemRequest = { title: "A book" }) {
  const response = await request(`${path}/items`, "POST", item, owner);
  expect(response.status).toBe(201);
  return await response.json() as ItemBase;
}

test("upgrades existing lists and keeps the oldest claim per list and giver", async () => {
  const migrations = new URL("../netlify/database/migrations/", import.meta.url);
  const initial = await readFile(new URL("0001_init.sql", migrations), "utf8");
  const upgrade = await readFile(new URL("0002_quantity_coupons.sql", migrations), "utf8");
  const { transaction } = await import("../server/db.ts");
  await transaction(async (client) => {
    await client.query("CREATE SCHEMA migration_test; SET LOCAL search_path TO migration_test");
    await client.query(initial);
    await client.query(`
      INSERT INTO lists (slug, title, owner_name, owner_key_hash, unwrap_at)
      VALUES ('first', 'First list', 'Riya', 'owner', now()), ('other', 'Other list', 'Riya', 'owner', now());
      INSERT INTO items (list_id, title)
      SELECT id, 'Oldest' FROM lists WHERE slug = 'first' UNION ALL
      SELECT id, 'Newest' FROM lists WHERE slug = 'first' UNION ALL
      SELECT id, 'Other' FROM lists WHERE slug = 'other';
      INSERT INTO claims (item_id, list_id, giver_name, giver_token_hash, created_at)
      SELECT id, list_id, title, 'same-giver', now() - CASE WHEN title = 'Oldest' THEN interval '1 day' ELSE interval '0' END
      FROM items;
    `);
    await client.query(upgrade);
    const { rows } = await client.query(`
      SELECT i.title, i.quantity, i.coupon_code, c.giver_name, c.voucher_code, c.ip_hash
      FROM items i LEFT JOIN claims c ON c.item_id = i.id ORDER BY i.title
    `);
    expect(rows).toEqual([
      { title: "Newest", quantity: 1, coupon_code: null, giver_name: null, voucher_code: null, ip_hash: null },
      { title: "Oldest", quantity: 1, coupon_code: null, giver_name: "Oldest", voucher_code: null, ip_hash: null },
      { title: "Other", quantity: 1, coupon_code: null, giver_name: "Other", voucher_code: null, ip_hash: null },
    ]);
  });
});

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

test("accepts exactly three of 20 simultaneous claims for a quantity-three item", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner, { title: "A book", quantity: 3 });
  const claimPath = `/items/${item.id}/claim`;
  const responses = await Promise.all(Array.from({ length: 20 }, (_, index) => request(
    claimPath, "POST", { giverName: `Giver ${index}` },
    { [GIVER_HEADER]: randomBytes(32).toString("base64url") }, `198.51.100.${index + 1}`,
  )));
  expect(responses.map(({ status }) => status).sort()).toEqual([...Array(3).fill(200), ...Array(17).fill(409)]);
  const counts = [];
  for (const response of responses) {
    const data = await response.json();
    if (response.ok) counts.push(data.item.claimedCount);
    else expect(data).toMatchObject({ error: "already_claimed" });
  }
  expect(counts.sort()).toEqual([1, 2, 3]);
  expect(await (await request(path)).json()).toMatchObject({ items: [{ claimedCount: 3, claimed: true }] });
});

test("shows quantities and coupons, then reveals gifts in claim order only to the owner", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner, { title: "A book", quantity: 3, couponCode: "  WINTER15  " });
  const unclaimed = await addItem(path, owner);
  expect(item).toMatchObject({ quantity: 3, couponCode: "WINTER15" });
  expect(unclaimed).toMatchObject({ quantity: 1, couponCode: null });
  const claimPath = `/items/${item.id}/claim`;
  const firstGift = { giverName: "Mira", message: "Happy holidays!", voucherCode: "AMZN-GIFT-7Q2K-9XPL" };

  expect((await request(`${path}/manage`)).status).toBe(401);
  const first = await request(claimPath, "POST", firstGift, undefined, "198.51.100.1");
  expect(first.status).toBe(200);
  const { giverToken, item: firstItem } = await first.json() as ClaimResponse;
  expect(firstItem).toEqual({ ...item, claimedCount: 1, claimed: false, mine: true, removed: false });
  const giver = { [GIVER_HEADER]: giverToken };
  const second = await request(claimPath, "POST", { giverName: "Arjun" }, undefined, "198.51.100.2");
  expect(second.status).toBe(200);
  expect(await second.json()).toMatchObject({ item: { claimedCount: 2, claimed: false, mine: true } });
  const third = await request(claimPath, "POST", { giverName: "Leena" }, undefined, "198.51.100.3");
  expect(third.status).toBe(200);
  expect(await third.json()).toMatchObject({ item: { claimedCount: 3, claimed: true, mine: true } });
  const full = await request(claimPath, "POST", { giverName: "Sam" }, undefined, "198.51.100.4");
  expect(full.status).toBe(409);
  expect(await full.json()).toMatchObject({ error: "already_claimed" });

  const manage = await (await request(`${path}/manage`, "GET", undefined, owner)).json();
  const publicView = await (await request(path)).json();
  expect(publicView.list.status).toBe("open");
  expect(manage).toEqual({ list: publicView.list, items: [item, unclaimed] });
  const privateFields = /"(claimedCount|claimed|mine|myClaimItemId|gifts?|giverName|message|voucherCode|ipHash)"\s*:/;
  expect(JSON.stringify(manage)).not.toMatch(privateFields);
  expect(publicView.myClaimItemId).toBeNull();
  expect(publicView.items[0]).toEqual({ ...item, claimedCount: 3, claimed: true, mine: false, removed: false });
  const giverView = await (await request(path, "GET", undefined, giver)).json();
  expect(giverView.myClaimItemId).toBe(item.id);
  expect(giverView.items[0]).toEqual({ ...item, claimedCount: 3, claimed: true, mine: true, removed: false });

  const unwrapped = await (await request(`${path}/unwrap`, "POST", undefined, owner)).json();
  expect(unwrapped.list.status).toBe("unwrapped");
  expect(unwrapped.items).toEqual([
    { ...item, gifts: [firstGift, { giverName: "Arjun", message: null, voucherCode: null }, { giverName: "Leena", message: null, voucherCode: null }] },
    { ...unclaimed, gifts: [] },
  ]);
  const publicReveal = await (await request(path, "GET", undefined, giver)).text();
  for (const view of [JSON.stringify(publicView), JSON.stringify(giverView), publicReveal]) {
    expect(view).not.toMatch(/"(gifts?|giverName|message|voucherCode|giverToken|ipHash)"\s*:/);
    for (const value of [...Object.values(firstGift), "Arjun", "Leena"]) expect(view).not.toContain(value);
  }
  expect((await request(claimPath, "POST", firstGift)).status).toBe(423);
  expect((await request(claimPath, "DELETE", undefined, giver)).status).toBe(423);
});

test("limits a giver to one claim per list and lets them release a removed item", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner);
  const other = await addItem(path, owner, { title: "Sketchbook" });
  const itemPath = `/items/${item.id}`;
  const otherList = await createList();
  expect((await request(itemPath, "PATCH", { title: "A novel" }, otherList.owner)).status).toBe(401);
  const updated = await (await request(itemPath, "PATCH", { title: "A novel", note: null, position: 2 }, owner)).json();
  expect(updated).toEqual({ ...item, title: "A novel", position: 2 });

  const claim = { giverName: "Ari" };
  const { giverToken } = await (await request(`${itemPath}/claim`, "POST", claim)).json();
  const giver = { [GIVER_HEADER]: giverToken };
  const repeated = await request(`${itemPath}/claim`, "POST", { ...claim, sharedNetwork: true }, giver);
  expect(repeated.status).toBe(409);
  expect(await repeated.json()).toMatchObject({ error: "already_claimed" });
  const anotherClaim = await request(`/items/${other.id}/claim`, "POST", { ...claim, sharedNetwork: true }, giver);
  expect(anotherClaim.status).toBe(409);
  expect(await anotherClaim.json()).toMatchObject({ error: "limit_reached" });
  const otherListItem = await addItem(otherList.path, otherList.owner);
  expect((await request(`/items/${otherListItem.id}/claim`, "POST", claim, giver)).status).toBe(200);
  expect((await request(`${itemPath}/claim`, "DELETE")).status).toBe(401);
  expect((await request(itemPath, "DELETE", undefined, owner)).status).toBe(204);
  expect((await (await request(path)).json()).items).toHaveLength(1);
  const giverView = await (await request(path, "GET", undefined, giver)).json();
  expect(giverView.myClaimItemId).toBe(item.id);
  expect(giverView.items).toEqual([
    { ...other, claimedCount: 0, claimed: false, mine: false, removed: false },
    { ...updated, claimedCount: 1, claimed: true, mine: true, removed: true },
  ]);
  expect((await request(`${itemPath}/claim`, "DELETE", undefined, giver)).status).toBe(204);
  expect((await (await request(path, "GET", undefined, giver)).json()).myClaimItemId).toBeNull();
  expect((await request(`${itemPath}/claim`, "POST", claim, giver)).status).toBe(404);
  const claimedAfterRelease = await request(`/items/${other.id}/claim`, "POST", claim, giver);
  expect(claimedAfterRelease.status).toBe(200);
  expect(await claimedAfterRelease.json()).toMatchObject({ giverToken, item: { id: other.id, claimedCount: 1, mine: true } });
});

test("requires confirmation for a different giver on a shared network and releases only their unit", async () => {
  const { path, slug, owner } = await createList();
  const item = await addItem(path, owner, { title: "A book", quantity: 2 });
  const other = await addItem(path, owner);
  const claimPath = `/items/${item.id}/claim`;
  const first = await request(claimPath, "POST", { giverName: "Mira" });
  expect(first.status).toBe(200);
  const second = { [GIVER_HEADER]: randomBytes(32).toString("base64url") };
  const conflict = await request(`/items/${other.id}/claim`, "POST", { giverName: "Sam", sharedNetwork: false }, second);
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ error: "shared_network" });
  expect((await request(claimPath, "DELETE", undefined, second)).status).toBe(401);
  expect((await request(claimPath, "POST", { giverName: "Sam", sharedNetwork: true }, second)).status).toBe(200);
  const { rows: [list] } = await database.query<{ id: string }>("SELECT id FROM lists WHERE slug = $1", [slug]);
  const expectedHash = createHash("sha256").update(`${list!.id}:${visitorIp}`).digest("hex");
  const { rows } = await database.query("SELECT ip_hash FROM claims WHERE item_id = $1", [item.id]);
  expect(rows).toEqual([{ ip_hash: expectedHash }, { ip_hash: expectedHash }]);

  expect((await request(claimPath, "DELETE", undefined, second)).status).toBe(204);
  const remaining = await (await request(path, "GET", undefined, second)).json();
  expect(remaining.myClaimItemId).toBeNull();
  expect(remaining.items[0]).toMatchObject({ claimedCount: 1, claimed: false, mine: false });
  const firstGiver = { [GIVER_HEADER]: (await first.json()).giverToken };
  expect(await (await request(path, "GET", undefined, firstGiver)).json()).toMatchObject({ myClaimItemId: item.id });
  expect((await request(claimPath, "DELETE", undefined, firstGiver)).status).toBe(204);
  expect((await request(claimPath, "POST", { giverName: "Sam" }, second)).status).toBe(200);
});

test("validates quantities and codes and prevents reducing quantity below the claimed count", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner, { title: "A book", quantity: 3, couponCode: "WINTER15" });
  const itemPath = `/items/${item.id}`;
  for (const invalid of [{ quantity: 0 }, { quantity: 21 }, { quantity: 1.5 }, { quantity: "2" }, { couponCode: "A".repeat(41) }]) {
    expect((await request(`${path}/items`, "POST", { title: "A book", ...invalid }, owner)).status).toBe(400);
    expect((await request(itemPath, "PATCH", invalid, owner)).status).toBe(400);
  }
  const claimPath = `${itemPath}/claim`;
  for (const invalid of [{ voucherCode: "A".repeat(81) }, { sharedNetwork: "true" }]) {
    expect((await request(claimPath, "POST", { giverName: "Sam", ...invalid })).status).toBe(400);
  }
  expect((await request(claimPath, "POST", { giverName: "Sam" })).status).toBe(200);
  expect((await request(claimPath, "POST", { giverName: "Mira", sharedNetwork: true })).status).toBe(200);
  const rejected = await request(itemPath, "PATCH", { quantity: 1 }, owner);
  expect(rejected.status).toBe(400);
  expect(await rejected.json()).toEqual({ error: "bad_request", message: "Some of these are already claimed" });
  expect(await (await request(path)).json()).toMatchObject({ items: [{ quantity: 3, couponCode: "WINTER15", claimedCount: 2, claimed: false }] });
  const patched = await request(itemPath, "PATCH", { quantity: 2, couponCode: "   " }, owner);
  expect(patched.status).toBe(200);
  expect(await patched.json()).toEqual({ ...item, quantity: 2, couponCode: null });
  expect(await (await request(path)).json()).toMatchObject({ items: [{ claimedCount: 2, claimed: true, couponCode: null }] });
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
  expect(view.items[0].gifts).toEqual([{ giverName: "Mira", message: null, voucherCode: null }]);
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
  expect((await unwrap.json()).items[0].gifts).toEqual(claim.ok ? [{ giverName: "Ravi", message: null, voucherCode: null }] : []);
});

test("sends public SSE claim counts without gift details", async () => {
  const { path, owner } = await createList();
  const item = await addItem(path, owner, { title: "A book", quantity: 2 });
  const claimPath = `/items/${item.id}/claim`;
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
      const first = await request(claimPath, "POST", { giverName: "Mira", message: "Secret gift", voucherCode: "PRIVATE" });
      expect(first.status).toBe(200);
      expect((await reader.read()).value).toBe(`event: claimed\ndata: ${JSON.stringify({ type: "claimed", itemId: item.id, claimedCount: 1 })}\n\n`);
      expect((await request(claimPath, "POST", { giverName: "Sam", sharedNetwork: true })).status).toBe(200);
      expect((await reader.read()).value).toBe(`event: claimed\ndata: ${JSON.stringify({ type: "claimed", itemId: item.id, claimedCount: 2 })}\n\n`);
      expect((await request(claimPath, "DELETE", undefined, { [GIVER_HEADER]: (await first.json()).giverToken })).status).toBe(204);
      expect((await reader.read()).value).toBe(`event: released\ndata: ${JSON.stringify({ type: "released", itemId: item.id, claimedCount: 1 })}\n\n`);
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
  const view = await (await request(`/lists/${slug}/manage`, "GET", undefined, owner)).json() as Extract<OwnerListView, { list: { status: "unwrapped" } }>;
  expect(view.list).toMatchObject({ ownerName: "Riya", status: "unwrapped" });
  expect(view.items).toHaveLength(6);
  expect(view.items.filter((item) => item.gifts.length)).toHaveLength(5);
  const multiGift = view.items.find((item) => item.quantity === 3);
  expect(multiGift?.gifts).toHaveLength(2);
  expect(new Set(multiGift?.gifts.map((gift) => gift.giverName)).size).toBe(2);
  expect(view.items.flatMap((item) => item.gifts)).toContainEqual(expect.objectContaining({ voucherCode: "AMZN-GIFT-7Q2K-9XPL" }));
  expect(view.items).toContainEqual(expect.objectContaining({ couponCode: "WINTER15" }));
  expect(view.items.filter((item) => item.note)).toHaveLength(3);
  for (const item of view.items) expect(item.priceText).toMatch(/^₹\d+(?:,\d{3})?$/);
  expect((await request("/preview", "POST", { slug, url: "https://example.com" })).status).toBe(401);
  expect((await request("/preview", "POST", { slug, url: "http://127.0.0.1" }, owner)).status).toBe(422);
  expect((await request("/preview", "POST", { slug, url: "file:///private" }, owner)).status).toBe(400);
});

test("limits list creation by visitor IP and returns JSON for missing API endpoints", async () => {
  visitorIp = "192.0.2.2";
  for (let count = 0; count < 10; count++) await createList();
  const limited = await request("/demo", "POST", undefined, { "X-Forwarded-For": "192.0.2.3" });
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(await limited.json()).toMatchObject({ error: "rate_limited" });

  visitorIp = "192.0.2.3";
  await createList();
  const missing = await request("/unknown", "POST");
  expect(missing.status).toBe(404);
  expect(await missing.json()).toMatchObject({ error: "not_found" });
});

describe("item photos", () => {
  const blobs = new Map<string, { data: ArrayBuffer; metadata: Record<string, unknown> }>();
  const imageStore: ImageStore = {
    async set(key, data, { metadata }) {
      if (blobs.has(key)) return { modified: false };
      blobs.set(key, { data: data.slice(0), metadata });
      return { modified: true };
    },
    async getWithMetadata(key) {
      return blobs.get(key) ?? null;
    },
  };
  let list: Awaited<ReturnType<typeof createList>>;
  const jpeg = Uint8Array.of(0xff, 0xd8, 0xff);
  const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBP");

  beforeAll(async () => {
    list = await createList();
  });

  function upload(body: Uint8Array<ArrayBuffer>, headers?: HeadersInit, path = list.path) {
    return app.request(`/api${path}/images`, { method: "POST", headers, body }, { imageStore });
  }

  test.each([
    ["image/jpeg", "jpg", jpeg],
    ["image/png", "png", png],
    ["image/webp", "webp", webp],
  ] as const)("uploads and serves %s with immutable caching and security headers", async (contentType, extension, signature) => {
    const bytes = new Uint8Array(contentType === "image/png" ? IMAGE_MAX_BYTES : 64);
    bytes.set(signature);
    const response = await upload(bytes, { ...list.owner, "Content-Type": contentType });
    expect(response.status).toBe(201);
    const { imageUrl } = await response.json() as UploadImageResponse;
    expect(imageUrl).toMatch(new RegExp(`^/api/images/[A-Za-z0-9_-]{22}\\.${extension}$`));
    expect(blobs.get(imageUrl.split("/").at(-1)!)?.metadata).toEqual({ contentType, slug: list.slug });

    const image = await app.request(imageUrl, undefined, { imageStore });
    expect(image.status).toBe(200);
    expect(image.headers.get("Content-Type")).toBe(contentType);
    expect(image.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(image.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(image.headers.get("Content-Security-Policy")).toBe("default-src 'none'");
    expect(Buffer.from(await image.arrayBuffer()).equals(bytes)).toBe(true);
    expect((await app.request(`${imageUrl}%0A`, undefined, { imageStore })).status).toBe(404);
  });

  test.each([
    ["wrong magic bytes", "image/jpeg", Uint8Array.of(1, 2, 3)],
    ["mismatched magic bytes", "image/jpeg", png],
    ["unsupported content type", "image/gif", jpeg],
  ] as const)("rejects %s", async (_reason, contentType, bytes) => {
    const response = await upload(bytes, { ...list.owner, "Content-Type": contentType });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "bad_request" });
  });

  test("rejects oversized photos from the declared length and the actual bytes", async () => {
    const large = new Uint8Array(IMAGE_MAX_BYTES + 1);
    large.set(jpeg);
    const headers = { ...list.owner, "Content-Type": "image/jpeg" };
    for (const response of await Promise.all([
      upload(jpeg, { ...headers, "Content-Length": String(large.length) }),
      upload(large, headers),
      upload(large, { ...headers, "Content-Length": String(jpeg.length) }),
    ])) {
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "bad_request", message: "Image is too large" });
    }
    const item = await request(`${list.path}/items`, "POST", { title: "A book", padding: " ".repeat(32 * 1024) }, list.owner);
    expect(item.status).toBe(400);
    expect(await item.json()).toEqual({ error: "bad_request", message: "Request body is too large" });
  });

  test("requires an existing list and its owner key", async () => {
    const headers = { "Content-Type": "image/jpeg" };
    const unauthorized = await upload(jpeg, headers);
    expect(unauthorized.status).toBe(401);
    expect(await unauthorized.json()).toMatchObject({ error: "unauthorized" });
    expect((await upload(jpeg, { ...headers, [OWNER_HEADER]: "wrong" })).status).toBe(401);
    const missing = await upload(jpeg, { ...headers, ...list.owner }, "/lists/missing");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: "not_found" });
  });

  test("returns 404 for missing images and invalid keys", async () => {
    for (const key of ["A".repeat(22) + ".jpg", "..%2Fx", "A".repeat(22) + ".jpg%0A"]) {
      const response = await app.request(`/api/images/${key}`, undefined, { imageStore });
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toMatchObject({ error: "not_found" });
    }
  });

  test("accepts uploaded image paths and HTTPS image URLs on both item writes", async () => {
    const uploadResponse = await upload(jpeg, { ...list.owner, "Content-Type": "image/jpeg" });
    expect(uploadResponse.status).toBe(201);
    const { imageUrl } = await uploadResponse.json() as UploadImageResponse;
    const added = await request(`${list.path}/items`, "POST", { title: "With a photo", imageUrl }, list.owner);
    expect(added.status).toBe(201);
    expect(await added.json()).toMatchObject({ imageUrl });

    const remoteUrl = "https://example.com/photo.png";
    const remote = await request(`${list.path}/items`, "POST", { title: "Remote photo", imageUrl: remoteUrl }, list.owner);
    expect(remote.status).toBe(201);
    const item = await remote.json() as ItemBase;
    expect(item.imageUrl).toBe(remoteUrl);
    const patched = await request(`/items/${item.id}`, "PATCH", { imageUrl }, list.owner);
    expect(patched.status).toBe(200);
    expect(await patched.json()).toMatchObject({ imageUrl });
    const remotePatch = await request(`/items/${item.id}`, "PATCH", { imageUrl: remoteUrl }, list.owner);
    expect(remotePatch.status).toBe(200);
    expect(await remotePatch.json()).toMatchObject({ imageUrl: remoteUrl });
  });

  test("rejects unsafe and inexact image paths on both item writes", async () => {
    const item = await addItem(list.path, list.owner);
    for (const imageUrl of ["/api/images/../x", "javascript:alert(1)", `/api/images/${"A".repeat(22)}.jpg\n`]) {
      const added = await request(`${list.path}/items`, "POST", { title: "Invalid photo", imageUrl }, list.owner);
      const patched = await request(`/items/${item.id}`, "PATCH", { imageUrl }, list.owner);
      for (const response of [added, patched]) {
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: "bad_request", message: expect.stringContaining("imageUrl") });
      }
    }
  });

  test("limits uploads after 30 requests per IP", async () => {
    const headers = { ...list.owner, "Content-Type": "image/jpeg" };
    for (let count = 0; count < 30; count++) expect((await upload(jpeg, headers)).status).toBe(201);
    const limited = await upload(jpeg, headers);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await limited.json()).toMatchObject({ error: "rate_limited" });
    visitorIp = "192.0.2.5";
    expect((await upload(jpeg, headers)).status).toBe(201);
  });
});
