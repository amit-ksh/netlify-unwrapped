import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Dedicated config so backend tests in tests/ run alongside any browser-side tests in src/.
// Date tests assume UTC (same as vite.config.ts), so results don't depend on the machine's time zone.
process.env.TZ = "UTC";
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  test: { include: ["tests/**/*.test.ts", "src/**/*.test.ts"] },
});
