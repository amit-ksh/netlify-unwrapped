import { Hono } from "hono";
import { db } from "../../server/db.ts";
import { api } from "../../server/routes.ts";
import { spaShell } from "./spa-shell.ts";

const app = new Hono();

app.get("/api/hello", (c) => c.json({ ok: true }));

app.get("/api/health", async (c) => {
  const [row] = await db.sql<{ now: string; count: string }>`SELECT now(), count(*) FROM lists`;
  return c.json({ ok: true, dbTime: row?.now, lists: Number(row?.count ?? 0) });
});

app.route("/api", api);
app.all("/api/*", (c) => c.json({ error: "not_found", message: "Endpoint not found" }, 404));

// Static files win over the server on Netlify, so a request only reaches here when no file
// matched. For non-/api GETs answer with the SPA shell (embedded at build time, see
// scripts/embed-shell.mjs; a self-fetch is not possible because the public host is not
// visible to the server).
app.get("*", (c) => c.html(spaShell));

export default app;
