import vue from "@vitejs/plugin-vue";
import { resolve } from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// For the SFC test; the package itself has no .vue files
	plugins: [vue()],
	build: {
		// Published unminified, as libraries are: readable stack traces, and app bundlers minify anyway
		minify: false,
		lib: {
			entry: resolve(__dirname, "src/index.ts"),
			formats: ["es"],
			fileName: "index",
		},
		rollupOptions: {
			// Every lang-core entry stays external: one copy of lang-core per app (brands, registry).
			external: [/^vue$/, /^zod(\/.*)?$/, /^@openuidev\/(lang-core|devtools)(\/.*)?$/],
		},
	},
	test: {
		include: ["src/**/*.test.ts"],
		environment: "jsdom",
	},
});
