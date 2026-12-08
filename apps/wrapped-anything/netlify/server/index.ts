import { getContext } from "@netlify/server";
import { Hono } from "hono";
import { z } from "zod";
import { Story, Verdict } from "../../shared/api.ts";
import { pool } from "../../server/db.ts";
import { api } from "../../server/routes.ts";
import { pageShell } from "./share.ts";
import { spaShell } from "./spa-shell.ts";

const app = new Hono();

app.get("/api/health", async (c) => {
  const [row] = (await pool.query<{ now: string; decks: string }>("SELECT now(), (SELECT count(*) FROM decks) AS decks")).rows;
  return c.json({ ok: true, dbTime: row?.now, decks: Number(row?.decks ?? 0) });
});

app.route("/api", api);
app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

function publicUrl(requestUrl: string): URL {
  try {
    return getContext().url ?? new URL(requestUrl);
  } catch {
    return new URL(requestUrl);
  }
}

const GENERIC_DESCRIPTION = "Drop in any export and get a swipeable year in review you can share and compare with a friend.";
const slugOk = (s: string) => /^[a-zA-Z0-9]{1,20}$/.test(s);

async function deckMeta(slug: string): Promise<{ story: z.infer<typeof Story>; name: string | null } | null> {
  if (!slugOk(slug)) return null;
  const { rows } = await pool.query<{ story: unknown; name: string | null }>("SELECT story, name FROM decks WHERE slug = $1", [slug]);
  const parsed = rows[0] ? Story.safeParse(rows[0].story) : null;
  return parsed?.success ? { story: parsed.data, name: rows[0]!.name } : null;
}

app.get("/w/:slug", async (c) => {
  const url = publicUrl(c.req.url);
  c.header("Cache-Control", "public, max-age=60");
  try {
    const deck = await deckMeta(c.req.param("slug"));
    if (deck) {
      const { persona } = deck.story;
      return c.html(pageShell(spaShell, url, `${deck.story.title} · Wrapped Anything`, `${persona.name}: ${persona.line} Make your own year in review.`));
    }
  } catch {
    // Keep the share link usable when preview metadata is unavailable.
  }
  return c.html(pageShell(spaShell, url, "Wrapped Anything", GENERIC_DESCRIPTION));
});

app.get("/c/:a/:b", async (c) => {
  const url = publicUrl(c.req.url);
  c.header("Cache-Control", "public, max-age=60");
  try {
    const [a, b] = [c.req.param("a"), c.req.param("b")];
    const [da, db] = await Promise.all([deckMeta(a), deckMeta(b)]);
    if (da && db) {
      const sorted = [a, b].sort();
      const { rows } = await pool.query<{ verdict: unknown }>(
        "SELECT verdict FROM comparisons WHERE a_slug = $1 AND b_slug = $2", [sorted[0], sorted[1]],
      );
      const verdict = rows[0] ? Verdict.safeParse(rows[0].verdict) : null;
      const title = `${da.name ?? da.story.title} vs ${db.name ?? db.story.title} · Wrapped Anything`;
      const description = verdict?.success ? verdict.data.headline : "Two years in review, side by side.";
      return c.html(pageShell(spaShell, url, title, description));
    }
  } catch {
    // fall through to the generic shell
  }
  return c.html(pageShell(spaShell, url, "Wrapped Anything", GENERIC_DESCRIPTION));
});

app.get("*", (c) => c.html(pageShell(spaShell, publicUrl(c.req.url), "Wrapped Anything", GENERIC_DESCRIPTION)));

export default app;
