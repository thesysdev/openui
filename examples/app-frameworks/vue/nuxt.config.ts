import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";

// Until @openuidev/vue-lang 1.3.0 is on npm, the example links the workspace packages: bundle them
// and point them at this app's own vue and zod, so the browser never loads two copies.
const openuiDeps = ["@openuidev/lang-core", "@openuidev/vue-lang"];
const local = (pkg: string) => fileURLToPath(new URL(`./node_modules/${pkg}`, import.meta.url));

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  ssr: false,
  devtools: { enabled: false },
  css: ["~/assets/css/main.css"],
  components: false,
  alias: { zod: local("zod") },
  app: {
    head: {
      title: "OpenUI + Vue",
      htmlAttrs: { lang: "en" },
      meta: [{ name: "viewport", content: "width=device-width, initial-scale=1" }],
      link: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    },
  },
  nitro: {
    externals: { inline: openuiDeps },
  },
  vite: {
    plugins: [tailwindcss()],
    resolve: { dedupe: ["vue", "zod"] },
    optimizeDeps: { include: ["@openuidev/vue-lang"] },
  },
});
