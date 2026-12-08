import type {
  ApiError, ColumnMapping, CompareResponse, ConnectResponse, CreateDeckRequest, CreateDeckResponse, Deck, MapRequest, MapResponse, Provider,
} from "../../shared/api";
import * as mock from "./mock";

const USE_MOCK = import.meta.env.VITE_MOCK === "1";

export class ApiClientError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiClientError(0, "network", "Could not reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not json */ }
  if (!res.ok) {
    const e = (body ?? {}) as Partial<ApiError>;
    throw new ApiClientError(res.status, e.error ?? "error", e.message);
  }
  return body as T;
}

const json = (method: string, data: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data),
});

export function mapColumns(req: MapRequest): Promise<MapResponse> {
  if (USE_MOCK) return mock.mapColumns(req);
  return call("/api/map", json("POST", req));
}

export function createDeck(req: CreateDeckRequest): Promise<CreateDeckResponse> {
  if (USE_MOCK) return mock.createDeck(req);
  return call("/api/decks", json("POST", req));
}

export function getDeck(slug: string): Promise<Deck> {
  if (USE_MOCK) return mock.getDeck(slug);
  return call(`/api/decks/${encodeURIComponent(slug)}`);
}

export function deleteDeck(slug: string, deleteKey: string): Promise<void> {
  if (USE_MOCK) return mock.deleteDeck(slug, deleteKey);
  return call(`/api/decks/${encodeURIComponent(slug)}`, { method: "DELETE", headers: { "X-Delete-Key": deleteKey } });
}

export function compareDecks(a: string, b: string): Promise<CompareResponse> {
  if (USE_MOCK) return mock.compareDecks(a, b);
  return call("/api/compare", json("POST", { a, b }));
}

/** Fetch a year of public activity for a username (GitHub, Last.fm, Chess.com). */
export function connect(provider: Provider, username: string, year: number): Promise<ConnectResponse> {
  if (USE_MOCK) return mock.connect(provider, username, year);
  return call("/api/connect", json("POST", { provider, username: username.trim(), year }));
}

const PROVIDER_NAME: Record<Provider, string> = { github: "GitHub", lastfm: "Last.fm", chess: "Chess.com" };

/** Friendly line for a failed connect. `empty` means the user exists but had no activity that year. */
export function connectErrorMessage(e: unknown, provider: Provider, year: number): { code: string; message: string } {
  const name = PROVIDER_NAME[provider];
  const code = e instanceof ApiClientError ? e.code : "error";
  switch (code) {
    case "invalid": return { code, message: `That doesn't look like a ${name} username.` };
    case "not_found": return { code, message: `No such user on ${name}.` };
    case "empty": return { code, message: `No activity in ${year}. Try last year?` };
    case "not_configured": return { code, message: `${name} isn't set up yet.` };
    case "rate_limited": return { code, message: "Too many tries in a row. Give it a minute and try again." };
    case "upstream": return { code, message: `${name} didn't answer. Try again in a moment.` };
    case "network": return { code, message: "Could not reach the server. Check your connection and try again." };
    default: return { code, message: "Something went wrong on our side. Please try again." };
  }
}

/** Friendly sentence for any error coming out of the helpers above. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiClientError) {
    switch (e.code) {
      case "rate_limited": return "You are going a bit fast. Give it a minute and try again.";
      case "too_large": return "That file produced more data than we can take. Try a single year.";
      case "not_found": return "We could not find that deck. It may have been deleted.";
      case "different_domains": return "These two decks are about different things, so there is nothing fair to compare.";
      case "network": return e.message;
      default: return e.message && e.message !== e.code ? e.message : "Something went wrong on our side. Please try again.";
    }
  }
  return e instanceof Error ? e.message : "Something went wrong.";
}

// ---- Owner keys (kept on this device only) ----
const keyOf = (slug: string) => `wa:deck:${slug}`;
export function saveDeleteKey(slug: string, key: string) {
  try { localStorage.setItem(keyOf(slug), key); } catch { /* private mode */ }
}
export function getDeleteKey(slug: string): string | null {
  try { return localStorage.getItem(keyOf(slug)); } catch { return null; }
}
export function forgetDeleteKey(slug: string) {
  try { localStorage.removeItem(keyOf(slug)); } catch { /* ignore */ }
}
/** Most recent decks made on this device (slugs), for "compare with my deck" shortcuts. */
export function ownedSlugs(): string[] {
  try {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("wa:deck:")) out.push(k.slice(8));
    }
    return out;
  } catch { return []; }
}

export type { ColumnMapping };
