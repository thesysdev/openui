import vue from "@vitejs/plugin-vue";
import { resolve } from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// For the SFC test; the package itself has no .vue files
	plugins: [vue()],
	build: {
		lib: {
			entry: resolve(__dirname, "src/index.ts"),
			formats: ["es"],
			fileName: "index",
		},
		rollupOptions: {
			// Every lang-core entry stays external: one copy of lang-core per app (brands, registry).
			external: [/^vue$/, /^zod(\/.*)?$/, /^@openuidev\/lang-core(\/.*)?$/],
		},
	},
	test: {
		include: ["src/**/*.test.ts"],
		environment: "jsdom",
	},
});
