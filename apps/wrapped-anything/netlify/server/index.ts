import { Hono } from "hono";
import { db } from "../../server/db.ts";
import { spaShell } from "./spa-shell.ts";

const app = new Hono();

app.get("/api/health", async (c) => {
  await db.sql`INSERT INTO spike_pings DEFAULT VALUES`;
  const [row] = await db.sql<{ now: string; count: string }>`SELECT now(), count(*) FROM spike_pings`;
  return c.json({ ok: true, dbTime: row?.now, pings: Number(row?.count ?? 0) });
});

// SPIKE: proves AI Gateway works from Netlify Server. Removed after the spike.
let lastAi = 0;
app.get("/api/ai-ping", async (c) => {
  const env = ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "OPENAI_API_KEY", "GEMINI_API_KEY", "NETLIFY_AI_GATEWAY_KEY", "NETLIFY_AI_GATEWAY_URL"]
    .filter((k) => !!process.env[k]);
  if (Date.now() - lastAi < 5000) return c.json({ env, error: "slow down" }, 429);
  lastAi = Date.now();
  const base = process.env.ANTHROPIC_BASE_URL, key = process.env.ANTHROPIC_API_KEY;
  if (!base || !key) return c.json({ env, error: "no anthropic gateway env" }, 500);
  const started = Date.now();
  const r = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 40, messages: [{ role: "user", content: "Give a 5-word title for someone who read 42 books this year." }] }),
  });
  const body = await r.json().catch(() => null) as { content?: { text?: string }[]; usage?: unknown } | null;
  return c.json({ env, status: r.status, ms: Date.now() - started, text: body?.content?.[0]?.text ?? body, usage: body?.usage });
});

app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));
app.get("*", (c) => c.html(spaShell));

export default app;
