# Netlify Unwrapped

Wishlist Unwrap: a shared wishlist where friends secretly claim gifts. See `PLAN.md`.

## Layout

```
apps/wishlist-unwrap/   Netlify site #1 (Vite + React frontend, Hono on Netlify Server, Netlify Database)
packages/ui/            shared design tokens + Button
packages/tsconfig/      shared tsconfig bases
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

## Step 0 results

Verified locally (Node 24.23, netlify-cli 27.23, not logged in or linked by us):
- `pnpm install`, `pnpm -r typecheck`, `pnpm --filter wishlist-unwrap build`: pass.
- `netlify dev` from `apps/wishlist-unwrap`: `/api/hello`, `/api/health` (real local Postgres
  query via `@netlify/database`, migration `0001_init` applied), `/`, `/l/:slug`, `/m/:slug`,
  unknown deep paths (server catch-all returns the SPA shell), built static assets, and
  `/api/nope` (JSON 404) all behave as expected.

Not verifiable locally, check on the first real deploy:
1. Server found at `apps/wishlist-unwrap/netlify/server/index.ts` when the package directory is set
   (docs are silent on monorepos for Netlify Server).
2. Migrations at `apps/wishlist-unwrap/netlify/database/migrations` are picked up on deploy
   (docs silent on monorepos). Fallback: add `[db.migrations] path = ...` to `netlify.toml`.
3. Production routing: static files win; `/l/*` and `/m/*` rewrite to `/index.html` (redirects run
   before the server); `/api/*` must reach the server; other paths fall to the server catch-all.
   A blanket `/* /index.html 200` would swallow `/api/*`, so it is not used.
4. `publish = "apps/wishlist-unwrap/dist"` is resolved from the repo root (per the monorepo docs).
5. The server runs on Node 24 (`NODE_VERSION = "24"`), `getDatabase()` works there.

To deploy:
1. Create a GitHub repo `netlify-unwrapped`, add it as `origin`, push.
2. In Netlify (team on a credit-based plan; Free is fine), import the repo. Leave the base directory
   empty and set **Package directory** to `apps/wishlist-unwrap` (UI only). Build settings come from
   `apps/wishlist-unwrap/netlify.toml`.
3. Enable Netlify Database for the project, then deploy and open `/api/health`, `/api/hello`, and a
   deep link such as `/l/abc123`.
