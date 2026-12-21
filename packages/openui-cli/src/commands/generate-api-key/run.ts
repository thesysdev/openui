import * as fs from "node:fs";
import * as path from "node:path";

import { assertValidApiKeyName, CloudAuthError, mintCloudApiKey } from "../../lib/auth/mint";
import { AuthTelemetryClient } from "../../lib/auth/telemetry";
import type { CliContext } from "../../lib/context";
import { resolveInstallPackageManager } from "../../lib/detect-package-manager";
import { assertValidEnvVarName, DEFAULT_ENV_FILE, upsertEnvVar } from "../../lib/env";
import { isCi } from "../../lib/telemetry";
import { GenerateApiKeyTelemetryClient } from "./lib/telemetry";

export interface GenerateApiKeyOptions {
  file?: string;
  key?: string;
  name?: string;
}

const DEFAULT_ENV_KEY = "THESYS_API_KEY";

/**
 * A guess, from the environment, that a browser can open in front of the developer: false over SSH
 * and on Linux or BSD without a display. It only lets a coding agent try; whether a browser really
 * opened is checked when the sign-in starts (mintCloudApiKey's noBrowserError).
 */
export function hasLocalBrowser(
  e: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
): boolean {
  if (e["BROWSER"]) return true; // an opener is configured (Codespaces, WSL, a user's choice)
  if (e["SSH_CONNECTION"] || e["SSH_CLIENT"] || e["SSH_TTY"]) return false;
  if (platform === "darwin" || platform === "win32") return true;
  return !!(e["DISPLAY"] || e["WAYLAND_DISPLAY"]);
}

function resolveProjectName(explicit: string | undefined, cwd: string): string {
  const trimmed = explicit?.trim();
  if (trimmed) return trimmed;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as {
      name?: unknown;
    };
    if (typeof pkg.name === "string" && pkg.name.trim()) return pkg.name.trim();
  } catch {
    /* no package.json, or it isn't valid JSON */
  }
  return path.basename(cwd) || "OpenUI Cloud App";
}

export async function runGenerateApiKey(
  options: GenerateApiKeyOptions,
  ctx: CliContext,
): Promise<void> {
  const tel = new GenerateApiKeyTelemetryClient(ctx.telemetry);
  const authTel = new AuthTelemetryClient(ctx.telemetry);
  const t0 = Date.now();
  const file = options.file?.trim() || DEFAULT_ENV_FILE;
  const envKey = options.key?.trim() || DEFAULT_ENV_KEY;
  const projectName = resolveProjectName(options.name, ctx.cwd);
  assertValidEnvVarName(envKey, "--key");
  if (options.name?.trim()) assertValidApiKeyName(projectName);

  tel.trackStarted({
    env_file: path.basename(file),
    env_key: envKey,
  });

  // The sign-in happens in a browser and needs a person to finish it. A coding agent has no
  // terminal but runs beside the developer, whose browser opens. CI, scripts and remote machines
  // have no such browser, and would wait on a callback that never arrives.
  const interactiveRequired = () => {
    const { dlxCmd } = resolveInstallPackageManager();
    const fileArg = file === DEFAULT_ENV_FILE ? "" : ` --file ${file}`;
    return new CloudAuthError(
      "method_resolution",
      "INTERACTIVE_REQUIRED",
      "generate-api-key signs you in through a browser, so it needs an interactive shell. " +
        `Run this command yourself in a terminal:\n\n> ${dlxCmd} @openuidev/cli@latest generate-api-key${fileArg}`,
    );
  };
  const localAgent = ctx.activeAgent && !isCi() && hasLocalBrowser();
  if (!ctx.detectedInteractive && !localAgent) throw interactiveRequired();

  // An agent was let through on a guess: if no browser opens, stop now rather than wait out the
  // sign-in timeout. A person at the terminal can still open the printed link.
  const apiKey = await mintCloudApiKey(
    projectName,
    authTel,
    ctx.detectedInteractive ? undefined : interactiveRequired,
  );

  const filePath = path.resolve(ctx.cwd, file);
  upsertEnvVar(filePath, envKey, apiKey);

  const displayPath = path.relative(ctx.cwd, filePath) || file;
  console.info(`✅ ${envKey} written to ${displayPath}`);

  tel.trackSucceeded({
    auth_method: "oauth",
    env_file: path.basename(file),
    env_key: envKey,
    duration_ms: Date.now() - t0,
  });
}
