import { getContext } from "@netlify/server";
import { Hono } from "hono";
import { z } from "zod";
import { Story, Verdict } from "../../shared/api.ts";
import { pool } from "../../server/db.ts";
import { api } from "../../server/routes.ts";
import { ogRoutes } from "./og.ts";
import { pageShell } from "./share.ts";
import { spaShell } from "./spa-shell.ts";

const app = new Hono();

app.get("/api/health", async (c) => {
  const [row] = (await pool.query<{ now: string; decks: string }>("SELECT now(), (SELECT count(*) FROM decks) AS decks")).rows;
  return c.json({ ok: true, dbTime: row?.now, decks: Number(row?.decks ?? 0) });
});

app.route("/", ogRoutes); // before /api so /api/og/* is not caught by the JSON API
app.route("/api", api);
app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

/** The request path on the public origin (the server may see an internal host). */
function publicUrl(requestUrl: string): URL {
  const request = new URL(requestUrl);
  try {
    const origin = getContext().url?.origin;
    return origin ? new URL(`${request.pathname}${request.search}`, origin) : request;
  } catch {
    return request;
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

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/[\s,.;:!-]+$/, "")}…`);
const genericShell = (url: URL) => pageShell(spaShell, url, { title: "Wrapped Anything", description: GENERIC_DESCRIPTION });

app.get("/w/:slug", async (c) => {
  const url = publicUrl(c.req.url);
  c.header("Cache-Control", "public, max-age=60");
  try {
    const slug = c.req.param("slug");
    const deck = await deckMeta(slug);
    if (deck) {
      const { persona, title } = deck.story;
      return c.html(pageShell(spaShell, url, {
        title,
        description: clip(`${persona.name} — ${persona.line}`, 160),
        image: `${url.origin}/og/${slug}.png`,
        imageAlt: `${title} — ${persona.name}`,
      }));
    }
  } catch {
    // Keep the share link usable when preview metadata is unavailable.
  }
  return c.html(genericShell(url));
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
      const title = `${clip(da.name?.trim() || "Someone", 11)} vs ${clip(db.name?.trim() || "Someone", 11)}`;
      const description = verdict?.success ? clip(verdict.data.headline, 160) : "Two years in review, side by side.";
      return c.html(pageShell(spaShell, url, {
        title, description,
        image: `${url.origin}/og/c/${a}/${b}.png`,
        imageAlt: `${title}: ${description}`,
      }));
    }
  } catch {
    // fall through to the generic shell
  }
  return c.html(genericShell(url));
});

app.get("*", (c) => c.html(pageShell(spaShell, publicUrl(c.req.url))));

export default app;
