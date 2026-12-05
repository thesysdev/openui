import path from "node:path";
import { defineConfig, type Rolldown, type UserConfig } from "tsdown";
import packageJson from "./package.json" with { type: "json" };

const common: UserConfig = {
  format: ["esm", "cjs"],
  sourcemap: true,
  target: "es2022",
  outDir: "dist",
  define: {
    __OPENUI_LANG_CORE_VERSION__: JSON.stringify(packageJson.version),
  },
  deps: {
    neverBundle: [/^(?![./]|[A-Za-z]:[/\\])/],
  },
};

// A declarations-only build still runs a CommonJS JavaScript pass; drop its files, so the one
// JavaScript build below is the only one written.
const declarationsOnly: Rolldown.Plugin = {
  name: "declarations-only",
  generateBundle(_options, bundle) {
    for (const fileName of Object.keys(bundle)) {
      if (!/\.d\.[cm]?ts(\.map)?$/.test(fileName)) delete bundle[fileName];
    }
  },
};

// The runtime entry's own modules. Their declarations import every other type from
// "@openuidev/lang-core", so no type is declared twice and no declaration chunk is shared.
const src = path.resolve(import.meta.dirname, "src");
const runtimeOwn = [
  "runtime/runtime",
  "runtime/field-validator",
  "runtime/renders-same",
  "runtime/renderer/",
  "reactive",
].map((p) => path.join(src, p));
const isRuntimeOwn = (file: string) =>
  runtimeOwn.some((p) =>
    p.endsWith(path.sep) ? file.startsWith(p) : file.replace(/(\.d)?\.ts$/, "") === p,
  );

const runtimeImportsCore: Rolldown.Plugin = {
  name: "runtime-imports-core",
  resolveId: {
    order: "pre",
    handler(source, importer) {
      if (!importer || !source.startsWith(".") || !isRuntimeOwn(importer)) return null;
      const target = path.resolve(path.dirname(importer), source);
      return isRuntimeOwn(target) ? null : { id: "@openuidev/lang-core", external: true };
    },
  },
};

// The JavaScript is one build, so index and runtime share one copy of each module. The
// declarations are built without a shared chunk: a .d.ts that imports "./chunk-….mjs" is not
// followed by the Vue SFC compiler before 3.5.28 when it reads defineProps types.
export default defineConfig([
  {
    ...common,
    entry: {
      index: "src/index.ts",
      postinstall: "src/postinstall.ts",
      cloud: "src/cloud.ts",
      runtime: "src/runtime/runtime.ts",
    },
    dts: false,
    clean: true,
  },
  {
    ...common,
    entry: { index: "src/index.ts", postinstall: "src/postinstall.ts", cloud: "src/cloud.ts" },
    dts: { emitDtsOnly: true },
    plugins: [declarationsOnly],
    clean: false,
  },
  {
    ...common,
    entry: { runtime: "src/runtime/runtime.ts" },
    dts: { emitDtsOnly: true },
    plugins: [declarationsOnly],
    // Added here, not in plugins: tsdown leaves user plugins out of its CommonJS declarations pass
    inputOptions(options) {
      options.plugins = [options.plugins, runtimeImportsCore];
    },
    clean: false,
  },
]);
