# Wishlist Unwrap

**Gifts without spoilers.** A shared wishlist where friends secretly claim gifts, so nobody doubles up and the owner stays surprised until unwrap day. No accounts: the owner gets a private manage link and a public share link. Givers claim an item with a first name and a hidden note, other givers watch it flip to "taken" live, and on unwrap day the owner opens a wall of wrapped boxes to see who gave what.

Live: https://wishlist-unwrap.netlify.app (create a list, claim from the share link in a private window, then press **Unwrap now**). Built for Netlify Unwrapped, week 1. See `PLAN.md`.

<p>
  <img src="docs/screenshots/home-mobile.png" alt="Home, mobile" width="19%">
  <img src="docs/screenshots/giver-mobile.png" alt="Giver view, mobile" width="19%">
  <img src="docs/screenshots/unwrap-mobile.png" alt="Unwrap reveal, mobile" width="19%">
</p>

| Home | Giver view | Unwrap reveal |
| --- | --- | --- |
| <img src="docs/screenshots/home-desktop.png" alt="Home, desktop"> | <img src="docs/screenshots/giver-desktop.png" alt="Giver view, desktop"> | <img src="docs/screenshots/unwrap-desktop.png" alt="Unwrap reveal, desktop"> |

## How it uses Netlify Server

The whole backend is one Hono app on Netlify Server (`apps/wishlist-unwrap/netlify/server`), which also serves the SPA shell.

- **Secret claims, enforced by the server.** Owner and giver views come from separate serializers. While a list is open, the owner payload has no claim fields at all, and giver payloads never include another giver's name or message. It is not just hidden in the UI.
- **Atomic claims.** `INSERT ... ON CONFLICT` plus row locks, so two people racing for the same gift get exactly one winner and a clean `409 already_claimed`.
- **Live updates over Server-Sent Events.** The long-running server keeps an in-memory hub per list and pushes `claimed`, `released`, `item_added` and `unwrapped` events (never names or messages), with a 25s heartbeat. The client reconnects and also polls as a backup.
- **SSRF-safe link previews.** Pasted product URLs are fetched server-side: http(s) only, DNS resolved and private, loopback and link-local addresses blocked, 5s timeout, 1 MB cap, redirects re-checked. Falls back to manual entry when a store blocks bots.
- **Per-list share previews.** `/l/:slug` is rendered by the server with that list's title in the Open Graph tags, so a link pasted in a group chat shows the right card.
- **Netlify Database.** Postgres with SQL migrations in `apps/wishlist-unwrap/netlify/database/migrations`, applied on deploy.

## Layout

```
apps/wishlist-unwrap/
  netlify/server/    Hono entry (Netlify Server), share page and SPA shell rendering
  netlify/database/  SQL migrations
  server/            routes, queries, serializers, preview fetcher, SSE hub
  shared/api.ts      API contract shared by server and frontend (types only)
  src/               Vite + React + TypeScript frontend
  tests/             API tests
packages/ui/         design tokens, Button, Card, Modal, Toast, GiftBox and friends
packages/tsconfig/   shared tsconfig bases
```

## Run

Needs Node 24 (`.nvmrc`; Volta pin in `package.json`) and pnpm.

```bash
pnpm install
pnpm typecheck
pnpm build                       # builds the app and embeds the SPA shell into the server
cd apps/wishlist-unwrap
pnpm dev                         # = netlify dev, http://localhost:8888
# in a second terminal, once, to create the local tables:
NETLIFY_DB_URL=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(".netlify/state.json","utf8")).dbConnectionString)') \
  ../../node_modules/.bin/netlify database migrations apply
```

Notes:
- `netlify dev` serves the built `dist` statically (rebuilt on change via `vite build --watch`),
  not Vite's HMR server: Netlify Server sits in front of a proxied dev server and would answer
  Vite's `/src/*` requests with the SPA shell. The embedded shell is only refreshed by `pnpm build`.
- If `pnpm` scripts run under the wrong Node (Volta's pnpm shim is pinned to Node 22 on some
  machines), call the binaries directly, e.g. `node_modules/.bin/netlify`.
- Local migrations: the CLI looks for migrations at the repo root in a monorepo, so
  `netlify.toml` has a dev-context-only `db.migrations.path`. The CLI also connects to the
  root `.netlify/db`, not the one `netlify dev` starts in the package dir, hence `NETLIFY_DB_URL`.

## Deploy

1. Push to GitHub and import the repo in Netlify. Leave the base directory empty and set **Package directory** to `apps/wishlist-unwrap` (UI only). Build settings come from `apps/wishlist-unwrap/netlify.toml`.
2. Enable Netlify Database for the project, then deploy and open `/api/health`.

## Known limits

- The free plan runs a single Server instance, so the SSE hub lives in memory. A multi-instance plan would need a shared pub/sub layer; the client's 20s poll covers instance restarts meanwhile.
- The owner "No peeking" screen is a soft guard: it keys off the owner key in localStorage. The real protection is server-side, since the owner API never returns claim data before unwrap.
