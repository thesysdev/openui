import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const path = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const shim = (name) => path(`../src/browser-shims/${name}.ts`);

const common = {
  bundle: true,
  format: "esm",
  target: "es2022",
  minify: true,
  sourcemap: true,
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"development"',
  },
};

// The bus and react-lang always come from the host (through browser-shims/*).
const hostAliases = {
  "@openuidev/observability": shim("observability"),
  "@openuidev/react-lang": shim("react-lang"),
};

// React hosts: React is injected too; lucide-react is bundled in.
await build({
  ...common,
  entryPoints: [path("../src/browser.ts")],
  outfile: path("../dist/devtools.browser.js"),
  alias: {
    ...hostAliases,
    react: shim("react"),
    "react-dom": shim("react-dom"),
    "react/jsx-runtime": shim("jsx-runtime"),
  },
});
console.log("wrote dist/devtools.browser.js");

// Hosts without React (Vue, Svelte, Angular): React is bundled in.
await build({
  ...common,
  entryPoints: [path("../src/browser-standalone.ts")],
  outfile: path("../dist/devtools.standalone.js"),
  alias: hostAliases,
});
console.log("wrote dist/devtools.standalone.js");
