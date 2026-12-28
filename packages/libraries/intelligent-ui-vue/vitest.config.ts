import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic", jsxImportSource: "vue" },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    // Child processes, so a test can set the time zone.
    pool: "forks",
    // Some tests click through whole calendars, which a busy machine takes its time for.
    testTimeout: 60_000,
    // The time zone React was recorded in.
    env: { TZ: "UTC" },
  },
});
