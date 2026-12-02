import { defineConfig } from "tsdown";
import packageJson from "./package.json" with { type: "json" };

export default defineConfig({
  entry: {
    index: "src/index.ts",
    postinstall: "src/postinstall.ts",
    cloud: "src/cloud.ts",
    runtime: "src/runtime/runtime.ts",
    "internal-react": "src/runtime/internal-react.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  target: "es2022",
  outDir: "dist",
  clean: true,
  define: {
    __OPENUI_LANG_CORE_VERSION__: JSON.stringify(packageJson.version),
  },
  deps: {
    neverBundle: [/^(?![./]|[A-Za-z]:[/\\])/],
  },
});
