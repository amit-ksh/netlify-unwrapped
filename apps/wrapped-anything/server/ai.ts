import { createHash } from "node:crypto";
import { z } from "zod";
import { pool } from "./db.ts";

export const aiConfig = { timeoutMs: 15_000, dailyCap: 300, model: "claude-haiku-5-5" };

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** JSON.stringify with sorted keys so equal objects hash equally. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v);
}

export function toolSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  return rest;
}

/** True while fewer than the daily cap of AI calls have been made today (UTC). */
export async function aiBudgetLeft(): Promise<boolean> {
  try {
    const { rows } = await pool.query<{ n: string }>(
      "SELECT count(*) AS n FROM ai_calls WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
    );
    return Number(rows[0]?.n ?? 0) < aiConfig.dailyCap;
  } catch (error) {
    console.error("ai budget check failed", error);
    return false;
  }
}

async function record(kind: string, ok: boolean, ms: number) {
  try {
    await pool.query("INSERT INTO ai_calls (kind, ok, ms) VALUES ($1, $2, $3)", [kind, ok, Math.round(ms)]);
  } catch (error) {
    console.error("ai call log failed", error);
  }
}

export async function getCached<T>(hash: string, parse: (value: unknown) => T | null): Promise<T | null> {
  const { rows } = await pool.query<{ result: unknown }>("SELECT result FROM ai_cache WHERE hash = $1", [hash]);
  return rows[0] ? parse(rows[0].result) : null;
}

export async function putCache(hash: string, kind: string, result: unknown) {
  await pool.query(
    "INSERT INTO ai_cache (hash, kind, result) VALUES ($1, $2, $3::jsonb) ON CONFLICT (hash) DO NOTHING",
    [hash, kind, JSON.stringify(result)],
  );
}

export interface ToolCall<S extends z.ZodType> {
  kind: string;
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  inputSchema: Record<string, unknown>;
  parse: S;
  /** Extra validation after the zod parse; return an error message to reject. */
  check?: (value: z.infer<S>) => string | null;
  /** Repairs harmless problems (e.g. over-long strings) before the zod parse. */
  prepare?: (input: unknown) => unknown;
  maxTokens?: number;
}

export type ToolResult<T> = { ok: true; value: T } | { ok: false; reason: string };

/**
 * One forced tool call to the AI Gateway (Anthropic Messages API). Never throws: any problem
 * (no env, budget spent, HTTP error, timeout, bad output) comes back as { ok: false }.
 */
export async function callTool<S extends z.ZodType>(opts: ToolCall<S>): Promise<ToolResult<z.infer<S>>> {
  const base = process.env.ANTHROPIC_BASE_URL;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!base || !key) return { ok: false, reason: "no_gateway" };
  if (!(await aiBudgetLeft())) return { ok: false, reason: "budget" };

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), aiConfig.timeoutMs);
  let reason = "error";
  let value: z.infer<S> | undefined;
  try {
    const response = await fetch(`${base.replace(/\/+$/, "")}/v1/messages`, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: aiConfig.model,
        max_tokens: opts.maxTokens ?? 1200,
        system: opts.system,
        messages: [{ role: "user", content: opts.user }],
        tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.inputSchema }],
        tool_choice: { type: "tool", name: opts.toolName },
      }),
    });
    if (!response.ok) {
      reason = `http_${response.status}`;
    } else {
      const body = (await response.json()) as { content?: { type: string; name?: string; input?: unknown }[] };
      const block = body.content?.find((part) => part.type === "tool_use" && part.name === opts.toolName);
      const parsed = opts.parse.safeParse(opts.prepare ? opts.prepare(block?.input) : block?.input);
      if (!parsed.success) {
        reason = "invalid_output";
      } else {
        const problem = opts.check?.(parsed.data);
        if (problem) reason = problem;
        else value = parsed.data;
      }
    }
  } catch (error) {
    reason = controller.signal.aborted ? "timeout" : "network";
    if (reason === "network") console.error("ai gateway request failed", error instanceof Error ? error.name : error);
  } finally {
    clearTimeout(timer);
  }
  if (value === undefined) console.warn(`ai ${opts.kind} failed: ${reason}`);
  await record(opts.kind, value !== undefined, Date.now() - started);
  return value !== undefined ? { ok: true, value } : { ok: false, reason };
}

/** Truncate strings at the given max lengths (by key) and arrays at maxItems, recursively. */
/**
 * Fit text in `max` chars without ending mid-thought: keep whole sentences when at least one fits,
 * otherwise cut at a word boundary with an ellipsis.
 */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  // Last real sentence end: punctuation + space, but not an initial like "Ursula K. Le Guin".
  let end = -1;
  for (const m of head.matchAll(/[.!?](?= )/g)) {
    const i = m.index ?? -1;
    const initial = m[0] === "." && /(^|[\s(])[A-Z]$/.test(head.slice(Math.max(0, i - 2), i));
    if (!initial) end = i;
  }
  if (end >= 20) return head.slice(0, end + 1);
  if (/[.!?]$/.test(head)) return head;
  const space = head.lastIndexOf(" ", max - 2);
  return `${head.slice(0, space > 20 ? space : max - 1).replace(/[\s,;:]+$/, "")}…`;
}

export function clip(input: unknown, max: Record<string, number>, maxItems: Record<string, number> = {}): unknown {
  const walk = (v: unknown, key: string): unknown => {
    if (typeof v === "string") return max[key] && v.length > max[key]! ? shorten(v, max[key]!) : v;
    if (Array.isArray(v)) return (maxItems[key] ? v.slice(0, maxItems[key]) : v).map((x) => walk(x, key));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(input, "");
}
