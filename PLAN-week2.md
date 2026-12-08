# Wrapped Anything — Build Plan (Netlify Unwrapped, Week 2)

**Track 2 · Theme: Year in review · Primitives: Netlify AI Gateway + Netlify Database**
**Deadline: Mon Dec 14, 11:59pm PT (Tue Dec 15, 1:29pm IST).** Judging uses the last production deploy before then.
**Branch:** all work on `week2` (the Netlify project's production branch). **Never push `master` before Dec 18**; it redeploys Week 1.
**Live:** https://wrapped-anything.netlify.app (site id `ea7f5ee8-9a9f-4074-8894-e8495c6aad5d`, package dir `apps/wrapped-anything`).
**Contract:** `apps/wrapped-anything/shared/api.ts` is the source of truth for every request and response shape.

## 1. Pitch
> Drop in any export (Goodreads, Letterboxd, Strava, Spotify, your calendar, a bank CSV) and get a swipeable "your year" story you can share and compare with a friend.

Primitive line for the form:
> AI Gateway reads any unknown CSV (it maps the columns from the header and five sample rows) and writes each story: headlines, a persona and a closing card, built only from numbers the app has checked. Netlify Database stores decks behind share links, caches every AI result, and powers friend comparisons.

## 2. How it works
1. **Upload (browser):** the user drops a file or picks a sample. The browser detects the format:
   - Built-in parsers: Goodreads CSV, Letterboxd `diary.csv`, Strava `activities.csv`, Spotify `StreamingHistory*.json` / `Streaming_History_Audio_*.json`, calendar `.ics`.
   - Anything else that is a CSV goes to `POST /api/map` with the header row and 5 sample rows. The AI returns a `ColumnMapping`, the user sees "Looks like a bank statement: date = Txn Date, label = Description, amount = Debit" and can fix any column with dropdowns before continuing.
2. **Year:** default 2026 if it has data, otherwise the latest year that does. A year picker shows the years found.
3. **Stats (browser):** rows → `DeckStats` (contract). The raw file never leaves the device. Say this on the upload screen.
4. **Story (server):** `POST /api/decks` validates the stats, then asks AI Gateway for a `Story` (forced tool call, JSON schema). Cards point at stat refs; the browser renders the numbers. The server strips any AI sentence containing a number that is not in the stats, and falls back to a template story when AI fails or the budget is spent.
5. **Deck (browser):** full-screen story cards at `/w/:slug`, tap/swipe/arrow keys, progress bars on top, auto-advance 6s, hold to pause. The last card has Share, Save image, "Make your own" and "Compare with a friend".
6. **Compare:** a friend opening a shared deck can make their own (same domain) and then sees `/c/:a/:b`: both decks side by side and an AI verdict ("You read more, Rohan finished faster"), cached in the DB.

## 3. Server (Netlify Server + Hono)
| Method & path | Does |
|---|---|
| `POST /api/map` | AI column mapping. Validate that every returned column exists in `headers`; on mismatch retry once, then 422. Cache by sha256 of headers (not sample values). |
| `POST /api/decks` | Validate `CreateDeckRequest`, write story (AI or template), store, return `{ slug, deleteKey, deck }`. Cache story by sha256 of canonical stats JSON + name. |
| `GET /api/decks/:slug` | Deck or 404. Increments `views`. |
| `DELETE /api/decks/:slug` | `X-Delete-Key` (sha256 stored, constant-time compare) → 204. |
| `POST /api/compare` | Both decks, same domain, verdict (AI or template), cached in `comparisons` by ordered pair. |
| `GET /w/:slug`, `GET /c/:a/:b` | SPA shell with per-deck `og:title` / `og:description` (and `og:image` once the image route exists). |
| `GET /api/og/:slug.png` | Stretch: share image rendered from SVG. |

**AI rules:**
- Model `claude-haiku-5-5` via `ANTHROPIC_BASE_URL` / `ANTHROPIC_API_KEY` (auto-injected), Messages API with a single tool and `tool_choice: { type: "tool" }`. 15s timeout, `max_tokens` ≈ 1200.
- Free plan = 300 AI credits/month, $1 = 180 credits. Budget guard: table `ai_calls`; at most 300 AI calls per UTC day across the site, then template fallback (never an error).
- Rate limits per IP (in-memory): map 20/h, decks 10/h, compare 20/h. Body limit 64 KB.
- Prompt treats every label from the file as data, not instructions (labels go in a JSON block; system prompt says so).
- Tone: warm, witty, a little teasing, never mean; no emojis in headlines; 2026 spelled as the year in `stats.year`.

**Database (`0002_decks.sql`, drop the spike table):**
- `decks(id uuid pk, slug text unique, name text, domain text, source text, year int, stats jsonb, story jsonb, stats_hash text, delete_key_hash text, views int default 0, created_at timestamptz)`
- `comparisons(a_slug, b_slug, verdict jsonb, created_at, primary key(a_slug, b_slug))`
- `ai_cache(hash text pk, kind text, result jsonb, created_at)`
- `ai_calls(id bigint identity, kind text, ok bool, ms int, created_at)` + index on `created_at`
- Slugs: 8 chars from an unambiguous alphabet.

**Tests (vitest):** contract validation, number-stripping, template fallback when the gateway errors, mapping column validation, budget guard, delete-key check, compare domain check. Mock `fetch` for the gateway.

## 4. Frontend (Vite + React + Tailwind v4)
**Look: distinct from Week 1.** No snow, no gift boxes, and don't use `@unwrapped/ui`. Bold "year in review" style: full-bleed per-domain gradients, huge numbers, confident type (Google Fonts, e.g. Bricolage Grotesque + Instrument Serif). Each domain has its own palette. Polished on a phone first (most opens come from chat links), good on desktop (the deck is a centred 9:16 card with the page behind it).

Screens:
1. **Home `/`:** headline, drop zone, sample chips (one per built-in format plus a bank CSV), privacy line, small "how it works" strip, gallery of a few sample decks (created from the samples).
2. **Read `/new`:** detected format, rows found, year picker, and for AI-mapped CSVs the mapping with dropdowns to fix. Name field (optional). "Make my Wrapped" button → loading screen with fun progress copy while the story is written.
3. **Deck `/w/:slug`:** story cards (one renderer per card kind), animated count-ups, monthly bars, weekday/hour rhythm chart, top list, streak calendar strip. Respect `prefers-reduced-motion` (no auto-advance, fades only). Keyboard: ←/→, Space pauses, Esc exits to a grid of all cards.
4. **Compare `/c/:a/:b`:** two-column (stacked on mobile) stat duel with the verdict on top.
5. 404, error and loading states. A "Delete this deck" control for the owner (delete key in localStorage).

Browser modules: `src/lib/parse/*` (one file per source + `detect.ts` + `csv.ts` using papaparse + `ics.ts`), `src/lib/stats.ts` (rows → DeckStats), `src/lib/api.ts`. Normalised row: `{ date: Date; label: string; group?: string; measure?: number; rating?: number; hasTime: boolean }`.

Sample files in `public/samples/` (realistic, invented data for 2026, a few hundred rows each).

## 5. Schedule (PT)
| Day | Work |
|---|---|
| Dec 8 | ✅ Spike deploy (Server + DB + AI Gateway proven). Contract + plan. Start backend and frontend subagents. |
| Dec 9 | Backend done and tested; parsers, stats and upload/read screens. |
| Dec 10 | Deck renderer and all card kinds; wire to the live API. |
| Dec 11 | Compare, share image, delete, sample gallery; review pass. |
| Dec 12 | Mobile + accessibility pass, QA on the live site with every sample. |
| Dec 13 | Demo video with narration, README, `SUBMISSION-week2.md`. |
| Dec 14 | Buffer. Submit by afternoon PT, then freeze the `week2` branch. |

## 6. Workflow
Opus plans, owns the contract, reviews and deploys. **Claude subagents implement everything** (backend and frontend). Files are owned by one agent at a time:
- Backend: `server/`, `netlify/server/`, `netlify/database/`, `tests/`.
- Frontend: `src/`, `index.html`, `public/`.
- Contract changes (`shared/api.ts`) go through Opus.

## 7. Risks
| Risk | Mitigation |
|---|---|
| AI credits run out | Haiku, caching by hash, daily cap, template fallback that still looks good |
| AI invents numbers | Cards reference stats; server strips sentences with unknown numbers |
| Messy CSVs (dates, currencies, signs) | Built-in parsers for common exports; AI mapping plus manual fix dropdowns; date format detection |
| Prompt injection through file labels | Labels passed as JSON data; output is schema-checked and length-capped |
| Judges have no export handy | Sample chips and a gallery of ready-made decks |
