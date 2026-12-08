import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Dates are read as local wall-clock time; pin the zone so unit tests are deterministic.
if (process.env.VITEST) process.env.TZ = "UTC";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: { include: ["src/**/*.test.ts"] },
});
