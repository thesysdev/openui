import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { BUNDLED_FALLBACK_LIMITS, copyBundledSource, withBundledFallback } from "../bundled-source";
import { checkoutSource } from "../checkout";
import { cliErrorProperties, CreateError, type CliErrorProperties } from "../errors";

export const TEMPLATES_DIR = "templates";

export type ResolvedTemplate = {
  dir: string;
  /** Why the bundled copy was used; unset when the template came from GitHub. */
  downloadFailure?: CliErrorProperties;
};

export function throwTemplateSourceError(err: unknown, template: string): never {
  const properties = cliErrorProperties(err, {
    failure_stage: "preflight",
    error_class: "network",
    error_code: "TEMPLATE_MISSING",
  });
  const detail = err instanceof Error ? err.message : String(err);
  const message =
    properties.error_class === "network"
      ? `Could not download template "${template}" from GitHub: ${detail}. Check your network connection and try again.`
      : `Could not prepare template "${template}": ${detail}`;
  throw new CreateError(
    properties.failure_stage,
    message,
    properties.error_class,
    properties.error_code,
  );
}

export async function resolveTemplateSource(
  template: string,
  /** Set when GitHub already failed in this run: use the bundled copy without trying again. */
  opts: { downloadFailure?: CliErrorProperties } = {},
): Promise<ResolvedTemplate> {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "openui-template-"));
  const repoPath = `${TEMPLATES_DIR}/${template}`;
  const copyBundled = () => copyBundledSource(repoPath, dest);
  try {
    if (opts.downloadFailure) {
      copyBundled();
      return { dir: dest, downloadFailure: opts.downloadFailure };
    }
    const { downloadFailure } = await withBundledFallback<unknown>(
      () => checkoutSource(repoPath, { dest, ...BUNDLED_FALLBACK_LIMITS }),
      copyBundled,
    );
    return { dir: dest, downloadFailure };
  } catch (err) {
    fs.rmSync(dest, { recursive: true, force: true });
    if (err instanceof CreateError) throw err;
    throwTemplateSourceError(err, template);
  }
}
