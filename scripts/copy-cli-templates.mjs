import { cpSync, readdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// `openui create` falls back to this copy when it can't download the template from GitHub.
// Paths match the repository, so the CLI reads it like any other checkout.
const SOURCES = ["templates/templates.json", "templates/openui-cloud"];
const SKIPPED = new Set(["node_modules", ".next", ".turbo", "dist"]);

const root = fileURLToPath(new URL("..", import.meta.url));
const bundled = join(root, "packages/openui-cli/dist/bundled");

const shouldCopy = (source) => {
  const name = basename(source);
  return !SKIPPED.has(name) && !/^\.env(?!\.example$)/.test(name);
};

rmSync(bundled, { recursive: true, force: true });
for (const source of SOURCES) {
  cpSync(join(root, source), join(bundled, source), { recursive: true, filter: shouldCopy });
}

// npm leaves `.npmrc` out of published packages; the CLI restores the name when it copies.
for (const entry of readdirSync(bundled, { recursive: true })) {
  if (basename(entry) !== ".npmrc") continue;
  renameSync(join(bundled, entry), join(bundled, dirname(entry), "npmrc"));
}
