import * as fs from "node:fs";
import * as path from "node:path";

import { copyDir, localSourceDir, localSourcePath } from "./checkout";
import { cliErrorProperties, type CliErrorProperties } from "./errors";

/** Copied in by scripts/copy-cli-templates.mjs, with the repository's own paths. */
const BUNDLED_SOURCE_DIR = path.join(__dirname, "..", "bundled");

/** One short try: with a bundled copy ready, a slow GitHub isn't worth waiting for. */
export const BUNDLED_FALLBACK_LIMITS = { maxAttempts: 1, timeoutMs: 30_000 };

function bundledPath(repoPath: string): string {
  return localSourcePath(BUNDLED_SOURCE_DIR, repoPath, "the CLI package");
}

export function readBundledFile(repoPath: string): string {
  return fs.readFileSync(bundledPath(repoPath), "utf8");
}

export function copyBundledSource(repoPath: string, dest: string): void {
  copyDir(bundledPath(repoPath), dest);
  // npm leaves `.npmrc` out of published packages, so it ships as `npmrc`.
  for (const entry of fs.readdirSync(dest, { recursive: true, encoding: "utf8" })) {
    if (path.basename(entry) !== "npmrc") continue;
    fs.renameSync(path.join(dest, entry), path.join(dest, path.dirname(entry), ".npmrc"));
  }
}

/** `downloadFailure` is why GitHub failed, set only when the bundled copy was used. */
export async function withBundledFallback<T>(
  download: () => Promise<T>,
  readBundled: () => T,
): Promise<{ value: T; downloadFailure?: CliErrorProperties }> {
  try {
    return { value: await download() };
  } catch (error) {
    // CI tests the templates in OPENUI_SOURCE_DIR; the bundled copy would hide a broken one.
    if (localSourceDir()) throw error;
    return { value: readBundled(), downloadFailure: cliErrorProperties(error) };
  }
}
