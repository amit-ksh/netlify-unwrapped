// Workaround for a Netlify monorepo issue (seen with @netlify/build 37.x):
// the build copies migrations to <packagePath>/.netlify/internal/db/migrations,
// but production deploys of this package-directory site recorded no migrations.
// We also stage them at <repo root>/.netlify/internal/db/migrations, using the
// same layout Netlify uses (<name>/migration.sql). Run from the repo root in CI.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(appDir, "../..");
const src = join(appDir, "netlify/database/migrations");
const dest = join(repoRoot, ".netlify/internal/db/migrations");

if (!existsSync(src)) process.exit(0);
let count = 0;
for (const entry of readdirSync(src)) {
  const from = join(src, entry);
  if (statSync(from).isDirectory()) {
    if (!existsSync(join(from, "migration.sql"))) continue;
    mkdirSync(join(dest, entry), { recursive: true });
    cpSync(join(from, "migration.sql"), join(dest, entry, "migration.sql"));
  } else if (entry.endsWith(".sql")) {
    const name = entry.replace(/\.sql$/, "");
    mkdirSync(join(dest, name), { recursive: true });
    cpSync(from, join(dest, name, "migration.sql"));
  } else continue;
  count++;
}
console.log(`stage-migrations: staged ${count} migration(s) at ${dest}`);
