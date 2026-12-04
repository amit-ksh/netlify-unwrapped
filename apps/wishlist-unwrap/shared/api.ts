// Wishlist Unwrap: API contract shared by the server (netlify/server) and the frontend (src).
// TYPES ONLY, no runtime code, so both sides can import it. Change it only with both sides in mind.
// All endpoints live under /api, take and return JSON, and send errors as ApiError.

// ---------- Auth headers ----------
// Owner: the manage link is /m/:slug#key=<ownerKey>. The frontend reads the hash, stores it in
// localStorage["uw:owner:<slug>"], and sends it as the X-Owner-Key header.
// Giver: there is one giver token per list per browser, stored in localStorage["uw:giver:<slug>"].
// It is sent as X-Giver-Token on GET /lists/:slug (so `mine` can be worked out) and on claim/release.
// The first claim without a token makes the server issue one in ClaimResponse.
export const OWNER_HEADER = "X-Owner-Key";
export const GIVER_HEADER = "X-Giver-Token";

// ---------- Errors ----------
export type ErrorCode =
  | "bad_request"      // 400: validation failed (details in `message`)
  | "unauthorized"     // 401: missing or wrong owner key / giver token
  | "not_found"        // 404
  | "already_claimed"  // 409: someone else claimed the item first
  | "locked"           // 423: the list is unwrapped, so claiming is closed
  | "limit_reached"    // 409: this browser already claimed a gift in this list (1 gift per person per list)
  | "shared_network"   // 409: someone on this network (same IP) already claimed in this list.
                       //      The client may retry with ClaimRequest.sharedNetwork = true ("Shared Wi-Fi? Claim anyway").
  | "rate_limited"     // 429
  | "preview_failed"   // 422: could not fetch a preview; the client falls back to manual entry
  | "internal";        // 500
export interface ApiError { error: ErrorCode; message: string }

// ---------- Core shapes ----------
export type ListStatus = "open" | "unwrapped";
// "unwrapped" when unwrapped_at is set OR now >= unwrap_at (the server sets unwrapped_at lazily).

export interface ListSummary {
  slug: string;
  title: string;
  ownerName: string;
  unwrapAt: string;          // ISO 8601
  status: ListStatus;
  theme: "classic" | "festive" | "minimal";
}

export interface ItemBase {
  id: string;
  url: string | null;
  title: string;
  imageUrl: string | null;
  priceText: string | null;  // a display string such as "₹2,499" or "$35"; never parsed
  note: string | null;       // the owner's note, e.g. "size M, any colour but pink"
  position: number;
  quantity: number;          // 1..20. How many different people can each claim one unit
  couponCode: string | null; // a discount coupon the owner shares with givers, e.g. "SAVE20"; visible to givers
}

// The giver view. It NEVER includes another giver's name or message.
export interface GiverItem extends ItemBase {
  claimedCount: number;      // units claimed so far (0..quantity); counts only, never who
  claimed: boolean;          // claimedCount >= quantity (fully taken)
  mine: boolean;             // claimed with this browser's giver token
  removed: boolean;          // the owner removed it; only returned when mine === true
}
export interface GiverListView {
  list: ListSummary;
  items: GiverItem[];
  myClaimItemId: string | null; // the item this browser claimed in this list (max 1), or null
}

// The owner view while status === "open": NO claim information at all, enforced by a separate
// serializer on the server.
export type OwnerItemOpen = ItemBase;
// The owner view after unwrap: the reveal.
export interface OwnerItemUnwrapped extends ItemBase {
  gifts: Gift[];             // empty = nobody claimed it; up to `quantity` entries, oldest first
}
export interface Gift {
  giverName: string;
  message: string | null;
  voucherCode: string | null; // a gift card / voucher code the giver attached; revealed only now
}
export type OwnerListView =
  | { list: ListSummary & { status: "open" }; items: OwnerItemOpen[] }
  | { list: ListSummary & { status: "unwrapped" }; items: OwnerItemUnwrapped[] };

// ---------- Requests / responses ----------
// POST /api/lists
export interface CreateListRequest {
  title: string;             // 1..80 chars
  ownerName: string;         // 1..40 chars
  unwrapAt: string;          // ISO; must be in the future, at most 1 year ahead
  theme?: ListSummary["theme"];
}
export interface CreateListResponse { slug: string; ownerKey: string } // manage URL = /m/:slug#key=ownerKey

// GET /api/lists/:slug                [X-Giver-Token optional] -> GiverListView
// GET /api/lists/:slug/manage         [X-Owner-Key]            -> OwnerListView

// POST /api/lists/:slug/items         [X-Owner-Key]            -> ItemBase
export interface AddItemRequest {
  title: string;             // 1..120
  url?: string | null;       // http(s) only
  imageUrl?: string | null;  // an http(s) URL, OR an uploaded image path "/api/images/<key>" (see upload below)
  priceText?: string | null; // <= 30
  note?: string | null;      // <= 200
  quantity?: number;         // int 1..20, default 1. Lowering it below the current claimed count → 400
  couponCode?: string | null; // <= 40, trimmed
}
// PATCH /api/items/:id                [X-Owner-Key]            -> ItemBase
export type UpdateItemRequest = Partial<AddItemRequest> & { position?: number };
// DELETE /api/items/:id               [X-Owner-Key]            -> 204 (soft delete)

// POST /api/preview                   [X-Owner-Key of any list, plus `slug` in the body]
export interface PreviewRequest { slug: string; url: string }
export interface PreviewResponse { title: string | null; imageUrl: string | null; priceText: string | null }

// ---------- Photo upload (Netlify Blobs) ----------
// POST /api/lists/:slug/images        [X-Owner-Key]
//   Body: the raw image bytes (NOT multipart) with Content-Type image/jpeg | image/png | image/webp.
//   Max 2 MB (the frontend downscales to <= 1200px and WebP/JPEG first). The server checks magic bytes.
//   -> 201 UploadImageResponse. Use `imageUrl` as AddItemRequest.imageUrl / UpdateItemRequest.imageUrl.
//   Errors: 400 bad_request (wrong type / magic bytes), 413 → bad_request "Image is too large", 401, 404, 429.
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export interface UploadImageResponse { imageUrl: string } // "/api/images/<key>", same origin
// GET /api/images/:key                no auth → the image bytes, Cache-Control: public, max-age=31536000, immutable

// POST /api/items/:id/claim          [X-Giver-Token optional]
export interface ClaimRequest {
  giverName: string;         // 1..40
  message?: string | null;   // <= 280, shown to the owner only at unwrap
  voucherCode?: string | null; // <= 80, a gift card / voucher code; shown to the owner only at unwrap
  sharedNetwork?: boolean;   // true = the giver confirmed "Shared Wi-Fi? Claim anyway" after a shared_network 409
}
// Claim rules (server, under the list row lock):
//  1. Fully claimed item (count >= quantity) → 409 already_claimed.
//  2. This giver token already has a claim in this list → 409 limit_reached (hard, no override).
//  3. A claim in this list from the same IP (stored as a salted hash, never the raw IP) and sharedNetwork !== true
//     → 409 shared_network. With sharedNetwork === true the claim proceeds.
// Releasing a claim frees both the unit and the person's 1-per-list slot.
export interface ClaimResponse { giverToken: string; item: GiverItem }
// DELETE /api/items/:id/claim         [X-Giver-Token]          -> 204

// POST /api/lists/:slug/unwrap        [X-Owner-Key]            -> OwnerListView (status "unwrapped")

// POST /api/demo                      no auth, rate limited
// Creates a FRESH demo list: an owner "Riya", 6 items, 5 claimed by fake givers with messages,
// already unwrapped. Judges land straight on the reveal of their own copy.
export type DemoResponse = CreateListResponse;

// ---------- Live updates (SSE) ----------
// GET /api/lists/:slug/events: text/event-stream. `event:` is the type; `data:` is JSON.
// A heartbeat comment ": ping" is sent every 25s. Events NEVER carry giver names or messages.
export type LiveEvent =
  | { type: "claimed"; itemId: string; claimedCount: number }
  | { type: "released"; itemId: string; claimedCount: number }
  | { type: "item_added"; item: ItemBase }
  | { type: "item_updated"; item: ItemBase }
  | { type: "item_removed"; itemId: string }
  | { type: "unwrapped" };
