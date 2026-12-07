import adapter from "@sveltejs/adapter-auto";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
export default {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter(),
    alias: {
      // This example links the OpenUI packages from the repo, which carry their own zod.
      // Resolve every import of zod to this app's copy (not needed once you install them from npm).
      zod: "node_modules/zod",
    },
  },
};
