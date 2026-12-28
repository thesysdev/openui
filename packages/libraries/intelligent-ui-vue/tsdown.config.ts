import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  unbundle: true,
  root: "src",
  // ES modules only, like vue-lang: a require() of this package would fail on that one.
  format: ["esm"],
  dts: true,
  sourcemap: true,
  target: "es2022",
  outDir: "dist",
  clean: true,
  // Compiles the JSX. Without it the package would ship JSX as written.
  tsconfig: "tsconfig.build.json",
  // KaTeX's own sheet stays an import of that package, loaded on first use.
  external: [/\.css$/],
});
