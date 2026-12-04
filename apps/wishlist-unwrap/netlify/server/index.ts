import { Hono } from "hono";
import { getDatabase } from "@netlify/database";
import { spaShell } from "./spa-shell.ts";

// Created once per instance (top level), per Netlify docs.
const db = getDatabase();
const app = new Hono();

app.get("/api/hello", (c) => c.json({ ok: true }));

app.get("/api/health", async (c) => {
  const [row] = await db.sql<{ now: string; count: string }>`SELECT now(), count(*) FROM lists`;
  return c.json({ ok: true, dbTime: row?.now, lists: Number(row?.count ?? 0) });
});

// Static files win over the server on Netlify, so a request only reaches here when no file
// matched. For non-/api GETs answer with the SPA shell (embedded at build time, see
// scripts/embed-shell.mjs; a self-fetch is not possible because the public host is not
// visible to the server).
app.get("*", (c) => {
  if (new URL(c.req.url).pathname.startsWith("/api/")) return c.json({ error: "not_found" }, 404);
  return c.html(spaShell);
});

export default app;
