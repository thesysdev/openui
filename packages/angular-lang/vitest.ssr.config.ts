import { defineConfig } from "vitest/config";

// The server-render spec, in its own run: no browser testing platform, no jsdom.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.ssr.ts"],
  },
});
