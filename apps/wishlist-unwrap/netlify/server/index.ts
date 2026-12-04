import { getContext } from "@netlify/server";
import { Hono } from "hono";
import { db, pool } from "../../server/db.ts";
import { api } from "../../server/routes.ts";
import { genericShell, shareShell } from "./share.ts";
import { spaShell } from "./spa-shell.ts";

const app = new Hono();

app.get("/api/hello", (c) => c.json({ ok: true }));

app.get("/api/health", async (c) => {
  const [row] = await db.sql<{ now: string; count: string }>`SELECT now(), count(*) FROM lists`;
  return c.json({ ok: true, dbTime: row?.now, lists: Number(row?.count ?? 0) });
});

app.route("/api", api);
app.all("/api/*", (c) => c.json({ error: "not_found", message: "Endpoint not found" }, 404));

function publicUrl(requestUrl: string): URL {
  try {
    return getContext().url ?? new URL(requestUrl);
  } catch {
    return new URL(requestUrl);
  }
}

app.get("/l/:slug", async (c) => {
  const url = publicUrl(c.req.url);
  c.header("Cache-Control", "public, max-age=60");
  try {
    const { rows: [list] } = await pool.query<{ title: string; owner_name: string }>(
      "SELECT title, owner_name FROM lists WHERE slug = $1", [c.req.param("slug")],
    );
    if (list) return c.html(shareShell(spaShell, url, list.title, list.owner_name));
  } catch {
    // Keep the share link usable when preview metadata is unavailable.
  }
  return c.html(genericShell(spaShell, url));
});

// SPA fallback for any other non-/api route that reaches the server.
app.get("*", (c) => c.html(genericShell(spaShell, publicUrl(c.req.url))));

export default app;
