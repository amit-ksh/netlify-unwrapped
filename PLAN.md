# Wishlist Unwrap — Build Plan (Netlify Unwrapped, Week 1)

**Track 1 · Theme: Gifting · Primitive: Netlify Server**
**Deadline: Mon Dec 7, 11:59pm PT = Tue Dec 8, 1:29pm IST.** Judging uses the last production deploy before then. Do not deploy to production after the deadline.

## 1. The pitch (one line for the submission form)
> A shared wishlist where friends secretly claim gifts, so nobody doubles up and the owner is never spoiled until unwrap day.

**Primitive line for the form:**
> Netlify Server runs a Hono backend that keeps claims secret from the list owner, makes sure each gift can only be claimed once, streams live "just claimed" updates over Server-Sent Events, and fetches product previews from pasted links.

Judges score creativity, use of the primitive, and polish equally. So the plan puts weight on:
- the server doing things only a server can do (secrets, atomic claims, SSE, safe link fetching),
- a delightful unwrap moment, and
- no login, so judges can try it in 30 seconds.

## 2. How it works
**Roles (no accounts):**
- **Owner:** creates a list and gets two links: a private **manage link** (`/m/:slug#key=…`) and a public **share link** (`/l/:slug`). The owner key is also saved in localStorage.
- **Giver:** opens the share link, enters a first name, and claims an item. They get a giver token in localStorage, so they can release their claim later.

**Flow:**
1. Owner creates a list with a title, their name and an unwrap date (default Dec 25).
2. Owner pastes product links. The server fetches the title, image and price (with a manual fallback).
3. Owner shares the link in a group chat.
4. Givers see which items are free or taken, claim one, and add a hidden note. Other givers viewing the list see it change to "taken" live.
5. The owner's manage view **never shows claim status** before unwrap. The server enforces this; it's not just hidden in the UI.
6. On the unwrap date, or when the owner presses "Unwrap now" (which closes claiming), the owner sees a wall of wrapped boxes. Tapping each one plays a lid-off animation that reveals who's giving it and their note, with confetti.

**Peeking:** if the owner opens their own share link, the app detects the owner key in localStorage and shows a "No peeking!" screen. This is a soft guard; say so honestly in the README.

## 3. Monorepo layout (pnpm workspaces)
```
netlify-unwrapped/
├─ package.json            # root scripts, devDeps (typescript, prettier)
├─ pnpm-workspace.yaml     # apps/*, packages/*
├─ .nvmrc                  # 24
├─ PLAN.md
├─ packages/
│  ├─ ui/                  # shared design tokens, Button, Card, Confetti, GiftBox
│  └─ tsconfig/            # shared tsconfig bases
└─ apps/
   ├─ wishlist-unwrap/     # Netlify site #1 (package directory = apps/wishlist-unwrap)
   │  ├─ netlify.toml
   │  ├─ netlify/
   │  │  ├─ server/index.ts           # Hono app (the primitive)
   │  │  └─ database/migrations/0001_init.sql
   │  ├─ server/                      # routes, db queries, preview fetcher, SSE hub
   │  ├─ src/                         # Vite + React + TS frontend
   │  └─ tests/
   └─ wrapped-anything/    # Week 2, later. Its own Netlify site, created after Dec 1.
```
Each app is a **separate Netlify project** (rules require this), deployed from the same GitHub repo with a different package directory.

## 4. Stack
| Layer | Choice | Why |
|---|---|---|
| Backend | **Hono** on Netlify Server (`netlify/server/index.ts`) | Shown in Netlify's docs; long-running, so SSE works |
| Data | **Netlify Database** (Postgres) via `@netlify/database` | Atomic claims with a unique constraint; migrations run on deploy |
| Frontend | Vite + React + TypeScript + react-router | Fast; the static build is served alongside the server |
| Styling | Tailwind + shared `packages/ui` | Fast polish |
| Animation | CSS 3D box lid + `canvas-confetti` | The unwrap moment |
| Tests | Vitest (+ `@netlify/database-dev` for DB tests) | Covers the privacy and race guarantees |

Storage is not a judged primitive here. Netlify Server is the primitive, and the Database just supports it.

## 5. Data model (`0001_init.sql`)
```sql
create table lists (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,              -- short, unguessable (10 chars)
  title text not null,
  owner_name text not null,
  owner_key_hash text not null,           -- sha256 of owner key; never store raw
  unwrap_at timestamptz not null,
  unwrapped_at timestamptz,               -- set by "Unwrap now" or first view after unwrap_at
  theme text not null default 'classic',
  created_at timestamptz not null default now()
);
create table items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists(id) on delete cascade,
  url text, title text not null, image_url text, price_text text, note text,
  position int not null default 0,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create table claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references items(id) on delete cascade,  -- one claim per item
  list_id uuid not null references lists(id) on delete cascade,
  giver_name text not null,
  giver_token_hash text not null,
  message text,
  created_at timestamptz not null default now()
);
create index on items(list_id);
create index on claims(list_id);
```

## 6. API (Hono, all under `/api`)
| Method & path | Auth | Returns / does |
|---|---|---|
| `POST /lists` | none | Create list → `{ slug, ownerKey }` |
| `GET /lists/:slug` | none | Giver view: items + `claimed: boolean` + `mine: boolean`. **Never** includes giver names |
| `GET /lists/:slug/manage` | `X-Owner-Key` | Owner view: items **without any claim fields** until unwrapped; after unwrap, claims with names and notes |
| `POST /lists/:slug/items` | owner | Add an item (from preview or manual) |
| `PATCH /items/:id` / `DELETE /items/:id` | owner | Edit; delete is a soft delete (`removed_at`). Claimed items show givers "owner removed this" without telling the owner it was claimed |
| `POST /preview` | owner | `{ url }` → `{ title, image, price }` |
| `POST /items/:id/claim` | none | `{ giverName, message }` → `{ giverToken }`; returns 409 if already claimed |
| `DELETE /items/:id/claim` | `X-Giver-Token` | Release your own claim |
| `POST /lists/:slug/unwrap` | owner | Close claiming and reveal now |
| `GET /lists/:slug/events` | none | SSE stream: `claimed` / `released` / `item_added` / `unwrapped` (no names) |

**Rules enforced on the server (and covered by tests):**
1. **Privacy:** before `unwrapped_at`, no owner response contains claim data. One serializer per role, so a leak is impossible by construction.
2. **Atomic claims:** `INSERT INTO claims … ON CONFLICT (item_id) DO NOTHING RETURNING id`; no row returned → 409. Twenty parallel claims give exactly one 200.
3. **After unwrap:** claim and release return 423.
4. **Secrets:** owner and giver keys are 32 random bytes, stored only as sha256 and compared in constant time.
5. **Link preview safety:** http/https only, resolve DNS and block private, loopback and link-local IPs, 5s timeout, 1 MB cap, at most 3 redirects with each one re-checked. Parse `og:title`, `og:image`, `product:price:amount` and JSON-LD `Product.offers.price`. Many stores (Amazon, for example) block bots, so always offer manual entry.
6. **Rate limits:** in-memory per IP: list creation 10/hour, claims 30/hour, previews 60/hour.

**SSE hub:** an in-memory `Map<slug, Set<stream>>`. The free plan runs **one Server instance**, so in-memory broadcast is correct there. Send a heartbeat every 25s, because idle connections close at 60s. The client reconnects automatically and also polls every 20s as a backup, since the instance restarts after 5 minutes idle and every 8 hours.

## 7. Frontend screens
1. **Home** `/`: hero ("Make a wishlist nobody can spoil"), create form, a "See a demo list" button.
2. **Manage** `/m/:slug`: add items by link (preview card) or by hand, reorder, copy share link (WhatsApp/native share), an unwrap countdown, an "Unwrap now" button. A banner: "Claims are hidden from you — that's the point."
3. **Giver** `/l/:slug`: item grid with free/taken badges, a claim sheet (name + secret note), "You're giving this" with a release option, live toasts ("Someone just claimed the headphones 🎁").
4. **Unwrap** `/m/:slug/unwrap`: a grid of wrapped boxes in different paper patterns; tap → lid lifts → giver name and note; confetti; "Thank everyone" copies a message.
5. **No peeking** screen, plus empty states, a 404, and loading skeletons.

**Polish checklist:** works well on mobile (most opens come from a chat link), keyboard and screen-reader friendly, `prefers-reduced-motion` turns the unwrap into a fade, an OG share image per list, a favicon, under 150 KB of JS.

## 8. Before building (environment)
- [ ] **Node 24+** (you have 22.16): `fnm install 24` or nvm-windows. Netlify Server requires it.
- [ ] **Netlify CLI ≥ 27.17.0**: `pnpm add -g netlify-cli`, then `netlify login`.
- [ ] Netlify team on a **credit-based plan** (Free is fine).
- [ ] New GitHub repo `netlify-unwrapped`; the Netlify site is linked with package directory `apps/wishlist-unwrap`.

## 9. Schedule
### Step 0 — Deploy spike (≈2h, do first; this is the biggest risk)
The docs don't confirm three things. Prove them with a hello-world deploy before writing features:
1. Netlify Server finds `netlify/server/index.ts` **inside a monorepo package directory** with pnpm workspaces.
2. A Vite static build and the Hono server work on one site: `/api/*` reaches the server, static assets are served, and **SPA deep links** like `/l/abc` return `index.html`. Static files win over the server, so the likely fix is a Hono catch-all that serves the HTML shell. Check whether a `/* /index.html 200` redirect would swallow `/api`.
3. A Database migration runs on deploy, and `getDatabase()` works from the server.

**If 1 fails:** set the base directory to `apps/wishlist-unwrap` in the UI, or run that app's commands from its folder. Still one repo.

### Day 1 (Fri Dec 4–Sat Dec 5)
- Monorepo scaffold, shared `ui` package, Tailwind tokens
- Migration, DB module, the role serializers, all API routes
- Preview fetcher with the safety rules
- Tests: privacy, the 20-way claim race, SSRF blocks, 423 after unwrap
- Frontend: Home, Manage, Giver (with polling at this stage)

### Day 2 (Sun Dec 6)
- SSE hub plus the client hook (live toasts)
- Unwrap screen and animations, the No-peeking screen
- Mobile pass, accessibility pass, OG images, seeded **demo list** (already unwrapped, so judges see the reveal right away)
- Production deploy and the full flow in two browsers (owner + giver) on a real phone

### Mon Dec 7 — buffer, then submit by the afternoon IST
- README with screenshots, how it uses Netlify Server, and known limits
- Submit at netlify.com/unwrapped/submit: Track 1, Gifting, Netlify Server, the primitive line, live URL, team slug
- Post with #NetlifyUnwrapped. **Freeze production deploys** until winners are announced.

## 10. Task split for implementation subagents
Each task has its own files, so they can run in parallel after Step 0:
| # | Task | Owns |
|---|---|---|
| A | Scaffold monorepo + spike deploy | root, `apps/wishlist-unwrap/netlify*`, `packages/tsconfig` |
| B | DB migration + query layer + serializers + tests | `netlify/database`, `server/db`, `server/serialize`, `tests/` |
| C | API routes + rate limits + SSE hub | `netlify/server/index.ts`, `server/routes`, `server/sse` |
| D | Link preview fetcher + SSRF tests | `server/preview` |
| E | UI kit + Home / Manage / Giver screens | `packages/ui`, `src/pages/{home,manage,giver}` |
| F | Unwrap screen, animations, OG images, demo seed | `src/pages/unwrap`, `src/components/GiftBox`, `scripts/seed` |

Order: A → (B, D, E in parallel) → C → F → polish pass.

## 11. Stretch goals (only if Day 2 finishes early)
- "Chip in": several givers split one big gift
- Paper themes (classic, Diwali, minimal)
- Gift ideas via AI Gateway from the server ("suggest 5 items under ₹2,000 for a coffee lover")

## 12. Risks
| Risk | Mitigation |
|---|---|
| Netlify Server is Early Access; monorepo/SPA routing unverified | Step 0 spike before any feature work |
| Free plan: one instance, 5-minute idle stop | Fine for judging; SSE reconnect + polling backup; demo list loads quickly |
| Stores block preview scraping | Manual entry is always available; the demo uses links that preview reliably |
| Freight hackathon also due Dec 7 | Day 2 polish items are cuttable; the core flow (create → claim → unwrap) is done on Day 1 |
| Judges can't see the reveal without waiting until Dec 25 | Seeded demo list that is already unwrapped, plus "Unwrap now" |
