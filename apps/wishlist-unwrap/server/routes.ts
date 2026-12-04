import { randomBytes } from "node:crypto";
import { getContext } from "@netlify/server";
import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { GIVER_HEADER, IMAGE_MAX_BYTES, OWNER_HEADER } from "../shared/api.ts";
import type { ApiError, ClaimResponse, ErrorCode, Gift, GiverListView, LiveEvent, UploadImageResponse } from "../shared/api.ts";
import { pool, transaction } from "./db.ts";
import type { QueryClient } from "./db.ts";
import { eventStream, publish } from "./events.ts";
import { getImageStore, imageExtension, imageKeyPattern, imageUrlPattern, isImageType, readImageBytes } from "./images.ts";
import type { ImageStore } from "./images.ts";
import { fetchPreview, webUrl } from "./preview.ts";
import { giverItem, hash, itemBase, listSummary, matchesSecret, ownerOpen, ownerUnwrapped } from "./serialize.ts";
import type { ItemRow, ListRow } from "./serialize.ts";

export const api = new Hono<{ Bindings: { imageStore?: ImageStore } }>();

const statuses = {
  bad_request: 400, unauthorized: 401, not_found: 404, already_claimed: 409,
  limit_reached: 409, shared_network: 409,
  locked: 423, rate_limited: 429, preview_failed: 422, internal: 500,
} as const satisfies Record<ErrorCode, number>;

class ApiProblem extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function fail(code: ErrorCode, message: string): never {
  throw new ApiProblem(code, message);
}

function problem(c: Context, error: ErrorCode, message: string) {
  return c.json({ error, message } satisfies ApiError, statuses[error]);
}

api.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
api.onError((error, c) => {
  if (error instanceof ApiProblem) return problem(c, error.code, error.message);
  console.error("Unexpected wishlist API failure", error);
  return problem(c, "internal", "Something went wrong");
});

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

const text = (max: number) => z.string().trim().max(max).regex(/^[^\0]*$/u);
const url = z.string().trim().max(2048).refine((value) => webUrl(value) !== null, "Expected an HTTP or HTTPS URL");
const listInput = z.object({
  title: text(80).min(1),
  ownerName: text(40).min(1),
  unwrapAt: z.iso.datetime({ offset: true }),
  theme: z.enum(["classic", "festive", "minimal"]).default("classic"),
});
const itemInput = z.object({
  title: text(120).min(1),
  url: url.nullish(),
  imageUrl: z.union([url, z.string().regex(imageUrlPattern)]).nullish(),
  priceText: text(30).nullish(),
  note: text(200).nullish(),
  quantity: z.int().min(1).max(20).optional(),
  couponCode: text(40).nullish(),
});
const itemPatch = itemInput.partial().extend({ position: z.int().min(0).max(2_147_483_647).optional() });
const claimInput = z.object({
  giverName: text(40).min(1),
  message: text(280).nullish(),
  voucherCode: z.string().max(80).regex(/^[^\0]*$/u).nullish(),
  sharedNetwork: z.boolean().optional(),
});
const previewInput = z.object({ slug: text(100).min(1), url });
const secret = () => randomBytes(32).toString("base64url");

async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const json: unknown = await c.req.json().catch(() => fail("bad_request", "Expected a JSON request body"));
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path.length) fail("bad_request", `${issue.path.join(".")}: ${issue.message}`);
    fail("bad_request", "Invalid request body");
  }
  return parsed.data;
}

async function insertList(client: QueryClient, data: z.output<typeof listInput>, demo = false) {
  const ownerKey = secret();
  const ownerHash = hash(ownerKey);
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = randomBytes(8).toString("base64url").slice(0, 10);
    const { rows: [list] } = await client.query<{ id: string }>(`
      INSERT INTO lists (slug, title, owner_name, owner_key_hash, unwrap_at, theme, unwrapped_at)
      VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN clock_timestamp() END)
      ON CONFLICT (slug) DO NOTHING RETURNING id
    `, [slug, data.title, data.ownerName, ownerHash, data.unwrapAt, data.theme, demo]);
    if (list) return { id: list.id, slug, ownerKey };
  }
  throw new Error("Couldn't allocate a list slug");
}

function authorize(c: Context, list: Pick<ListRow, "owner_key_hash">) {
  if (!matchesSecret(c.req.header(OWNER_HEADER), list.owner_key_hash)) fail("unauthorized", "An owner key is required");
}

async function requireListOwner(c: Context, slug: string) {
  const { rows: [list] } = await pool.query<Pick<ListRow, "owner_key_hash">>(
    "SELECT owner_key_hash FROM lists WHERE slug = $1", [slug],
  );
  if (!list) fail("not_found", "List not found");
  authorize(c, list);
}

async function readList(c: Context, owner = false): Promise<ListRow> {
  const slug = c.req.param("slug");
  const { rows: [list] } = await pool.query<ListRow & { due: boolean }>(
    "SELECT *, unwrap_at <= now() AS due FROM lists WHERE slug = $1", [slug],
  );
  if (!list) fail("not_found", "List not found");
  if (owner) authorize(c, list);
  if (list.unwrapped_at || !list.due) return list;

  const { rows: [updated] } = await pool.query<ListRow>(`
    UPDATE lists SET unwrapped_at = now()
    WHERE id = $1 AND unwrapped_at IS NULL AND unwrap_at <= now() RETURNING *
  `, [list.id]);
  if (updated) {
    publish(updated.slug, { type: "unwrapped" });
    return updated;
  }

  // A concurrent request may have unwrapped the list while this request was reading it.
  const { rows: [current] } = await pool.query<ListRow>("SELECT * FROM lists WHERE id = $1", [list.id]);
  if (!current) fail("not_found", "List not found");
  return current;
}

async function withList<T>(
  c: Context,
  owner: boolean,
  run: (client: QueryClient, list: ListRow, events: LiveEvent[]) => Promise<T>,
  unwrapNow = false,
) {
  const id = c.req.param("id");
  if (id && !z.uuid().safeParse(id).success) fail("not_found", "Item not found");
  const events: LiveEvent[] = [];
  const { slug, response } = await transaction(async (client) => {
    // One row lock orders claim, release, item changes, and unwrap on every instance.
    const { rows: [list] } = id
      ? await client.query<ListRow>("SELECT * FROM lists WHERE id = (SELECT list_id FROM items WHERE id = $1) FOR UPDATE", [id])
      : await client.query<ListRow>("SELECT * FROM lists WHERE slug = $1 FOR UPDATE", [c.req.param("slug")]);
    if (!list) fail("not_found", id ? "Item not found" : "List not found");
    if (owner) authorize(c, list);
    if (!list.unwrapped_at) {
      const { rows: [updated] } = await client.query<Pick<ListRow, "unwrapped_at">>(`
        UPDATE lists SET unwrapped_at = clock_timestamp()
        WHERE id = $1 AND ($2 OR unwrap_at <= clock_timestamp()) RETURNING unwrapped_at
      `, [list.id, unwrapNow]);
      if (updated) {
        list.unwrapped_at = updated.unwrapped_at;
        events.push({ type: "unwrapped" });
      }
    }
    return { slug: list.slug, response: await run(client, list, events) };
  });
  for (const event of events) publish(slug, event);
  return response;
}

async function ownerView(client: QueryClient, list: ListRow) {
  if (!list.unwrapped_at) {
    const { rows } = await client.query<ItemRow>(`
      SELECT * FROM items WHERE list_id = $1 AND removed_at IS NULL ORDER BY position, created_at, id
    `, [list.id]);
    return ownerOpen(list, rows);
  }
  const { rows } = await client.query<ItemRow & { gifts: Gift[] }>(`
    SELECT i.*, COALESCE((
      SELECT jsonb_agg(jsonb_build_object('giverName', giver_name, 'message', message, 'voucherCode', voucher_code)
                       ORDER BY created_at, id)
      FROM claims WHERE item_id = i.id
    ), '[]'::jsonb) AS gifts
    FROM items i
    WHERE i.list_id = $1 AND i.removed_at IS NULL ORDER BY i.position, i.created_at, i.id
  `, [list.id]);
  return ownerUnwrapped(list, rows);
}

async function claimCount(client: QueryClient, itemId: string) {
  const { rows: [row] } = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM claims WHERE item_id = $1", [itemId],
  );
  return row!.count;
}

api.post("/lists/:slug/images", rateLimit(30), async (c) => {
  const slug = c.req.param("slug");
  if (!slug) fail("not_found", "List not found");
  await requireListOwner(c, slug);
  if (Number(c.req.header("Content-Length")) > IMAGE_MAX_BYTES) fail("bad_request", "Image is too large");

  const contentType = c.req.header("Content-Type")?.toLowerCase();
  if (!isImageType(contentType)) fail("bad_request", "Expected a JPEG, PNG, or WebP image");
  const bytes = await readImageBytes(c.req.raw);
  if (!bytes) fail("bad_request", "Image is too large");
  const extension = imageExtension(bytes, contentType);
  if (!extension) fail("bad_request", "Image bytes do not match Content-Type");

  const key = `${randomBytes(16).toString("base64url")}.${extension}`;
  const store = c.env?.imageStore ?? getImageStore();
  const { modified } = await store.set(key, bytes, { metadata: { contentType, slug }, onlyIfNew: true });
  if (!modified) throw new Error("Couldn't allocate an image key");
  return c.json({ imageUrl: `/api/images/${key}` } satisfies UploadImageResponse, 201);
});

// Image uploads enforce their own body limit before the JSON body middleware runs.
api.use("*", bodyLimit({ maxSize: 32 * 1024, onError: (c) => problem(c, "bad_request", "Request body is too large") }));

api.get("/images/:key", async (c) => {
  const key = c.req.param("key");
  if (!imageKeyPattern.test(key)) fail("not_found", "Image not found");
  const store = c.env?.imageStore ?? getImageStore();
  const image = await store.getWithMetadata(key, { type: "arrayBuffer" });
  if (!image) fail("not_found", "Image not found");
  const { contentType } = image.metadata;
  if (!isImageType(contentType)) throw new Error("Invalid stored image content type");
  return c.body(image.data, 200, {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  });
});

const listCreationLimit = rateLimit(10);
api.post("/lists", listCreationLimit, async (c) => {
  const data = await body(c, listInput);
  const now = Date.now();
  const unwrapAt = Date.parse(data.unwrapAt);
  const latest = new Date(now);
  latest.setUTCFullYear(latest.getUTCFullYear() + 1);
  if (!Number.isFinite(unwrapAt) || unwrapAt <= now || unwrapAt > latest.getTime()) {
    fail("bad_request", "unwrapAt must be in the future and at most one year ahead");
  }
  const { slug, ownerKey } = await insertList(pool, data);
  return c.json({ slug, ownerKey }, 201);
});

api.get("/lists/:slug", async (c) => {
  const list = await readList(c);
  const token = c.req.header(GIVER_HEADER);
  const { rows } = await pool.query<ItemRow & { claimed_count: number; mine: boolean }>(`
    SELECT i.*, c.claimed_count, c.mine
    FROM items i CROSS JOIN LATERAL (
      SELECT count(*)::int AS claimed_count, COALESCE(bool_or(giver_token_hash = $2), false) AS mine
      FROM claims WHERE item_id = i.id
    ) c
    WHERE i.list_id = $1 AND (i.removed_at IS NULL OR c.mine)
    ORDER BY i.position, i.created_at, i.id
  `, [list.id, token ? hash(token) : null]);
  const items = rows.map((item) => giverItem(item, item.claimed_count, item.mine));
  return c.json({ list: listSummary(list), items, myClaimItemId: items.find((item) => item.mine)?.id ?? null } satisfies GiverListView);
});

api.get("/lists/:slug/manage", async (c) => c.json(await ownerView(pool, await readList(c, true))));

api.post("/lists/:slug/items", async (c) => {
  const data = await body(c, itemInput);
  return withList(c, true, async (client, list, events) => {
    const { rows: [item] } = await client.query<ItemRow>(`
      INSERT INTO items (list_id, title, url, image_url, price_text, note, quantity, coupon_code, position)
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, LEAST(COALESCE(MAX(position)::bigint + 1, 0), 2147483647)
      FROM items WHERE list_id = $1 AND removed_at IS NULL RETURNING *
    `, [list.id, data.title, data.url ?? null, data.imageUrl ?? null, data.priceText ?? null, data.note ?? null,
      data.quantity ?? 1, data.couponCode || null]);
    if (!item) throw new Error("Item insertion returned no row");
    const response = itemBase(item);
    events.push({ type: "item_added", item: response });
    return c.json(response, 201);
  });
});

api.patch("/items/:id", async (c) => {
  const patch = await body(c, itemPatch);
  return withList(c, true, async (client, _list, events) => {
    const { rows: [current] } = await client.query<ItemRow>("SELECT * FROM items WHERE id = $1 AND removed_at IS NULL", [c.req.param("id")]);
    if (!current) fail("not_found", "Item not found");
    if (patch.quantity !== undefined && patch.quantity < await claimCount(client, current.id)) {
      fail("bad_request", "Some of these are already claimed");
    }
    const data = { ...itemBase(current), ...patch };
    const { rows: [updated] } = await client.query<ItemRow>(`
      UPDATE items SET title = $2, url = $3, image_url = $4, price_text = $5, note = $6, position = $7,
        quantity = $8, coupon_code = $9
      WHERE id = $1 RETURNING *
    `, [current.id, data.title, data.url, data.imageUrl, data.priceText, data.note, data.position,
      data.quantity, data.couponCode || null]);
    if (!updated) throw new Error("Item update returned no row");
    const item = itemBase(updated);
    events.push({ type: "item_updated", item });
    return c.json(item);
  });
});

api.delete("/items/:id", (c) => withList(c, true, async (client, _list, events) => {
  const { rows: [item] } = await client.query<{ id: string }>(`
    UPDATE items SET removed_at = clock_timestamp() WHERE id = $1 AND removed_at IS NULL RETURNING id
  `, [c.req.param("id")]);
  if (item) events.push({ type: "item_removed", itemId: item.id });
  return c.body(null, 204);
}));

api.post("/items/:id/claim", rateLimit(30), async (c) => {
  const data = await body(c, claimInput);
  const token = c.req.header(GIVER_HEADER);
  if (token !== undefined && !/^[A-Za-z0-9_-]{43}$/.test(token)) fail("unauthorized", "The giver token is invalid");
  return withList(c, false, async (client, list, events) => {
    if (list.unwrapped_at) return problem(c, "locked", "Claiming is closed");
    const { rows: [item] } = await client.query<ItemRow>("SELECT * FROM items WHERE id = $1 AND removed_at IS NULL", [c.req.param("id")]);
    if (!item) fail("not_found", "Item not found");
    const count = await claimCount(client, item.id);
    if (count >= item.quantity) fail("already_claimed", "Someone already claimed this gift");

    const giverToken = token ?? secret();
    const giverHash = hash(giverToken);
    const { rows: [existing] } = await client.query(
      "SELECT 1 FROM claims WHERE list_id = $1 AND giver_token_hash = $2", [list.id, giverHash],
    );
    if (existing) fail("limit_reached", "You already claimed a gift on this list");

    const ipHash = hash(`${list.id}:${requestIp()}`);
    if (data.sharedNetwork !== true) {
      const { rows: [shared] } = await client.query(
        "SELECT 1 FROM claims WHERE list_id = $1 AND ip_hash = $2 LIMIT 1", [list.id, ipHash],
      );
      if (shared) fail("shared_network", "Someone on this network already claimed a gift on this list");
    }

    await client.query(`
      INSERT INTO claims (item_id, list_id, giver_name, giver_token_hash, message, voucher_code, ip_hash, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())
    `, [item.id, list.id, data.giverName, giverHash, data.message ?? null, data.voucherCode ?? null, ipHash]);
    const claimedCount = count + 1;
    events.push({ type: "claimed", itemId: item.id, claimedCount });
    return c.json({ giverToken, item: giverItem(item, claimedCount, true) } satisfies ClaimResponse);
  });
});

api.delete("/items/:id/claim", (c) => withList(c, false, async (client, list, events) => {
  if (list.unwrapped_at) return problem(c, "locked", "Claiming is closed");
  const itemId = c.req.param("id");
  const token = c.req.header(GIVER_HEADER);
  if (!token) fail("unauthorized", "The giver token for this claim is required");
  const { rows } = await client.query(
    "DELETE FROM claims WHERE list_id = $1 AND giver_token_hash = $2 AND item_id = $3 RETURNING id",
    [list.id, hash(token), itemId],
  );
  if (!rows.length) fail("unauthorized", "The giver token for this claim is required");
  events.push({ type: "released", itemId, claimedCount: await claimCount(client, itemId) });
  return c.body(null, 204);
}));

api.post("/lists/:slug/unwrap", (c) => withList(c, true, async (client, list) => c.json(await ownerView(client, list)), true));

api.get("/lists/:slug/events", async (c) => {
  await readList(c);
  return eventStream(c.req.param("slug"), c.req.raw.signal);
});

api.post("/preview", rateLimit(60), async (c) => {
  const data = await body(c, previewInput);
  await requireListOwner(c, data.slug);
  const preview = await fetchPreview(data.url).catch(() => fail("preview_failed", "Couldn't preview this link. Enter the item details by hand."));
  return c.json(preview);
});

const demoItems: {
  title: string;
  priceText: string;
  note?: string;
  quantity?: number;
  couponCode?: string;
  gifts?: { giverName: string; message: string; voucherCode?: string }[];
}[] = [
  {
    title: "Hand-thrown cobalt ceramic mug", priceText: "₹899", note: "A big handle, please.", quantity: 3,
    gifts: [
      { giverName: "Mira", message: "For slow mornings and very strong coffee." },
      { giverName: "Nina", message: "For your next favorite blend.", voucherCode: "AMZN-GIFT-7Q2K-9XPL" },
    ],
  },
  {
    title: "Illustrated field guide to Indian birds", priceText: "₹1,299", note: "A used copy is perfect.",
    gifts: [{ giverName: "Arjun", message: "For our next walk in the rain." }],
  },
  {
    title: "Travel watercolor tin with 12 half pans", priceText: "₹1,549", note: "Earth tones if available.",
    gifts: [{ giverName: "Sam", message: "Pick a color for me when you open it." }],
  },
  {
    title: "Lemon shortbread in a keepsake tin", priceText: "₹649",
    gifts: [{ giverName: "Leena", message: "We can split the last one." }],
  },
  {
    title: "Sage green merino scarf", priceText: "₹1,899", couponCode: "WINTER15",
    gifts: [{ giverName: "Dev", message: "I found one in your favorite shade." }],
  },
  { title: "Pressed-leaf brass bookmark", priceText: "₹399" },
];

api.post("/demo", listCreationLimit, async (c) => {
  const response = await transaction(async (client) => {
    const { id, slug, ownerKey } = await insertList(client, {
      title: "Riya's holiday wishlist", ownerName: "Riya", unwrapAt: new Date().toISOString(), theme: "festive",
    }, true);
    for (const [position, { title, priceText, note, quantity, couponCode, gifts }] of demoItems.entries()) {
      const { rows: [item] } = await client.query<{ id: string }>(
        `INSERT INTO items (list_id, title, price_text, note, position, quantity, coupon_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [id, title, priceText, note ?? null, position, quantity ?? 1, couponCode ?? null],
      );
      if (!item) throw new Error("Demo item insertion returned no row");
      for (const { giverName, message, voucherCode } of gifts ?? []) {
        await client.query(`
          INSERT INTO claims (item_id, list_id, giver_name, giver_token_hash, message, voucher_code, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp())
        `, [item.id, id, giverName, hash(secret()), message, voucherCode ?? null]);
      }
    }
    return { slug, ownerKey };
  });
  return c.json(response, 201);
});
