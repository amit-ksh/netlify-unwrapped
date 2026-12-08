import type { ConnectResponse } from "../../shared/api.ts";

/** What a provider returns; the route adds `cached`. */
export type ConnectResult = Omit<ConnectResponse, "cached">;

export const MAX_ROWS = 20_000;
export const REQUEST_TIMEOUT_MS = 8_000;
export const TOTAL_BUDGET_MS = 20_000;
export const USER_AGENT = "wrapped-anything (https://github.com/netlify/wrapped-anything)";

export type ConnectErrorCode = "invalid" | "not_found" | "empty" | "upstream" | "not_configured";

export class ConnectError extends Error {
  readonly code: ConnectErrorCode;
  constructor(code: ConnectErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

export interface Fetcher {
  /** Raw fetch with a per-request timeout inside the overall budget. Network failures become 502 upstream. */
  raw(url: string, init?: RequestInit): Promise<Response>;
  /** GET JSON; 404 -> null; any other non-2xx or non-JSON body -> 502 upstream. */
  json<T>(url: string, init?: RequestInit): Promise<T | null>;
  text(url: string, init?: RequestInit): Promise<string | null>;
}

export function makeFetcher(totalMs = TOTAL_BUDGET_MS): Fetcher {
  const deadline = Date.now() + totalMs;
  const raw = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const left = deadline - Date.now();
    if (left <= 250) throw new ConnectError("upstream", "That account took too long to fetch. Try again in a moment.");
    try {
      return await fetch(url, {
        ...init,
        headers: { "User-Agent": USER_AGENT, ...(init.headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, left)),
      });
    } catch {
      throw new ConnectError("upstream", "Could not reach the provider. Try again in a moment.");
    }
  };
  return {
    raw,
    async json<T>(url: string, init?: RequestInit) {
      const res = await raw(url, { ...init, headers: { Accept: "application/json", ...(init?.headers as Record<string, string> | undefined) } });
      if (res.status === 404) return null;
      if (!res.ok) throw new ConnectError("upstream", `The provider answered ${res.status}.`);
      try {
        return (await res.json()) as T;
      } catch {
        throw new ConnectError("upstream", "The provider sent something unreadable.");
      }
    },
    async text(url: string, init?: RequestInit) {
      const res = await raw(url, init);
      if (res.status === 404) return null;
      if (!res.ok) throw new ConnectError("upstream", `The provider answered ${res.status}.`);
      return res.text();
    },
  };
}

/** Run `fn` over items with at most `limit` in flight; results keep input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

export const clip = (s: string, max = 120): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export const yearStart = (year: number) => Math.floor(Date.UTC(year, 0, 1) / 1000);
export const yearEnd = (year: number) => Math.floor(Date.UTC(year + 1, 0, 1) / 1000) - 1;
