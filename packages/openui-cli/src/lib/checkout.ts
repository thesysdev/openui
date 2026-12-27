import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { isTruthyEnv } from "./env";
import { cliErrorProperties, CreateError, type CliErrorProperties } from "./errors";
import { gitMissingMessage } from "./git-preflight";
import { withRetry, type RetryAttemptInfo } from "./retry";

const GIT_TIMEOUT_MS = 60_000;
const FETCH_TIMEOUT_MS = 30_000;
const PERMANENT_GIT_ERROR =
  /repository not found|couldn't find remote ref|authentication failed|terminal prompts disabled|bad config line|bad config variable/i;

/** Copied in by scripts/copy-cli-templates.mjs, with the repository's own paths. */
const BUNDLED_SOURCE_DIR = path.join(__dirname, "..", "bundled");

/** One short try: with a bundled copy ready, a slow GitHub isn't worth waiting for. */
export const BUNDLED_FALLBACK_LIMITS = { maxAttempts: 1, timeoutMs: 30_000 };

const SOURCE_OWNER = "thesysdev";
const SOURCE_REPO = "openui";
const SOURCE_REF = "main";

/** A GitHub repository to read from. Omitted means `thesysdev/openui@main`. */
export type SourceRepo = {
  owner: string;
  name: string;
};

function resolveSourceRepo(repo: SourceRepo | undefined): SourceRepo & { ref: string } {
  if (
    !repo ||
    (repo.owner.toLowerCase() === SOURCE_OWNER && repo.name.toLowerCase() === SOURCE_REPO)
  ) {
    return { owner: SOURCE_OWNER, name: SOURCE_REPO, ref: SOURCE_REF };
  }
  // Other repositories are read from their default branch.
  return { ...repo, ref: "HEAD" };
}

/**
 * Absolute path to a source-repository checkout to read templates from
 * instead of fetching `main` from GitHub, so CI can scaffold the templates of
 * the commit under test. Undocumented: requires `OPENUI_DEBUG`.
 */
export function localSourceDir(): string | undefined {
  if (!isTruthyEnv(process.env["OPENUI_DEBUG"])) return undefined;
  const dir = process.env["OPENUI_SOURCE_DIR"]?.trim();
  return dir || undefined;
}

function localSourcePath(
  sourceDir: string,
  normalizedPath: string,
  label = "OPENUI_SOURCE_DIR",
): string {
  const resolved = path.join(sourceDir, ...normalizedPath.split("/"));
  if (!fs.existsSync(resolved)) {
    throw new CreateError(
      "source_checkout",
      `Path "${normalizedPath}" was not in ${label} (${sourceDir}).`,
      "filesystem",
      "SOURCE_MISSING",
    );
  }
  return resolved;
}

export type SourceRequestOptions = {
  repo?: SourceRepo;
  onRetry?: (info: RetryAttemptInfo) => void;
  maxAttempts?: number;
  /** Limit for each network step, not for the whole download. */
  timeoutMs?: number;
};

export type SourceFetchOptions = SourceRequestOptions & {
  dest?: string;
};

export type FetchedFile = {
  content: string;
};

export type CheckedOutSource = {
  dir: string;
};

function posixRepoPath(repoPath: string): string {
  return repoPath.replace(/\\/g, "/").replace(/^\/+/, "");
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function isPermanentGitError(stderr: string): boolean {
  const status = /returned error:\s*(4\d\d)\b/i.exec(stderr)?.[1];
  return (
    PERMANENT_GIT_ERROR.test(stderr) ||
    (status !== undefined && !isRetryableHttpStatus(Number(status)))
  );
}

function runGit(
  args: string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<string> {
  const command = args[0];
  const mayAccessNetwork = command === "fetch" || command === "checkout";
  const download_step = `git_${command?.replace("-", "_")}`;
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      cwd: options.cwd,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        LC_ALL: "C",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      // git's own helper outlives the kill and would hold these pipes, and the CLI, open.
      child.stdout?.destroy();
      child.stderr?.destroy();
      reject(
        new CreateError(
          "source_checkout",
          `git ${command} timed out.`,
          mayAccessNetwork ? "network" : "process",
          mayAccessNetwork ? "CHECKOUT_FAILED" : "GIT_COMMAND_FAILED",
          { download_step, timed_out: true },
        ),
      );
    }, options.timeoutMs ?? GIT_TIMEOUT_MS);
    timeout.unref();
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timeout);
      if (error.code === "ENOENT") {
        reject(new CreateError("source_checkout", gitMissingMessage(), "process", "GIT_MISSING"));
        return;
      }
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) {
        resolve(stdout.trim());
        return;
      }
      const detail = stderr.trim().split("\n").at(-1) || `exit ${code}`;
      const networkFailure = mayAccessNetwork && !isPermanentGitError(stderr);
      reject(
        new CreateError(
          "source_checkout",
          `git ${command} failed: ${detail}${networkFailure ? ". Check your network connection and try again." : ""}`,
          networkFailure ? "network" : "process",
          networkFailure ? "CHECKOUT_FAILED" : "GIT_COMMAND_FAILED",
          { download_step, timed_out: false, ...(code === null ? {} : { exit_code: code }) },
        ),
      );
    });
  });
}

/** The code only: the message can hold a proxy address or a local path. */
function networkCode(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined;
  const code = cause instanceof Error ? (cause as NodeJS.ErrnoException).code : undefined;
  return typeof code === "string" ? code : undefined;
}

export async function fetchSourceFile(
  repoPath: string,
  opts: SourceRequestOptions = {},
): Promise<FetchedFile> {
  const normalizedPath = posixRepoPath(repoPath);
  const { owner, name: repoName, ref } = resolveSourceRepo(opts.repo);
  const sourceDir = ref === SOURCE_REF ? localSourceDir() : undefined;
  if (sourceDir) {
    return { content: fs.readFileSync(localSourcePath(sourceDir, normalizedPath), "utf8") };
  }
  const fetchOnce = async (): Promise<FetchedFile> => {
    const url = `https://raw.githubusercontent.com/${owner}/${repoName}/${ref}/${normalizedPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        headers: { Accept: "text/plain" },
        signal: controller.signal,
      });
      if (!response.ok) {
        const { status } = response;
        const retryable = isRetryableHttpStatus(status);
        throw new CreateError(
          "source_checkout",
          `Failed to fetch ${normalizedPath} (${status}).`,
          status === 404 ? "filesystem" : retryable ? "network" : "process",
          status === 404 ? "SOURCE_MISSING" : "CHECKOUT_FAILED",
          { download_step: "raw_file", timed_out: false, http_status: status },
        );
      }
      return { content: await response.text() };
    } catch (error) {
      if (error instanceof CreateError) throw error;
      const aborted = error instanceof Error && error.name === "AbortError";
      throw new CreateError(
        "source_checkout",
        `${aborted ? "Timed out fetching" : "Failed to fetch"} ${normalizedPath} from GitHub. Check your network connection and try again.`,
        "network",
        "CHECKOUT_FAILED",
        { download_step: "raw_file", timed_out: aborted, network_code: networkCode(error) },
      );
    } finally {
      clearTimeout(timer);
    }
  };
  return withRetry(`Fetching ${normalizedPath}`, fetchOnce, {
    maxAttempts: opts.maxAttempts,
    onRetry: opts.onRetry,
  });
}

export async function checkoutSource(
  repoPath: string,
  opts: SourceFetchOptions = {},
): Promise<CheckedOutSource> {
  const normalizedPath = posixRepoPath(repoPath).replace(/\/+$/, "");
  const { owner, name: repoName, ref } = resolveSourceRepo(opts.repo);
  const isOpenui = ref === SOURCE_REF;
  const repoLabel = isOpenui ? `${owner}/${repoName}@${ref}` : `${owner}/${repoName}`;
  const sourceDir = isOpenui ? localSourceDir() : undefined;
  if (sourceDir) {
    const dest = opts.dest ?? fs.mkdtempSync(path.join(os.tmpdir(), "openui-src-"));
    copyDir(localSourcePath(sourceDir, normalizedPath), dest);
    return { dir: dest };
  }
  const checkoutOnce = async (): Promise<CheckedOutSource> => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "openui-src-"));
    try {
      await runGit(["init", "--quiet"], { cwd: tmpDir });
      await runGit(["remote", "add", "origin", `https://github.com/${owner}/${repoName}.git`], {
        cwd: tmpDir,
      });
      await runGit(["fetch", "--depth", "1", "--filter=blob:none", "origin", ref], {
        cwd: tmpDir,
        timeoutMs: opts.timeoutMs,
      });
      if (normalizedPath) {
        await runGit(["sparse-checkout", "set", "--cone", normalizedPath], { cwd: tmpDir });
      }
      await runGit(["checkout", "--quiet", "FETCH_HEAD"], {
        cwd: tmpDir,
        timeoutMs: opts.timeoutMs,
      });

      const extracted = normalizedPath ? path.join(tmpDir, ...normalizedPath.split("/")) : tmpDir;
      if (!fs.existsSync(extracted)) {
        throw new CreateError(
          "source_checkout",
          `Path "${normalizedPath}" was not in ${repoLabel}.`,
          "filesystem",
          "SOURCE_MISSING",
        );
      }

      const dest = opts.dest ?? fs.mkdtempSync(path.join(os.tmpdir(), "openui-src-"));
      copyDir(extracted, dest);
      return { dir: dest };
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // On Windows a killed git can still hold its files; keep the download's own error.
      }
    }
  };
  return withRetry("Source checkout", checkoutOnce, {
    maxAttempts: opts.maxAttempts,
    onRetry: opts.onRetry,
  });
}

export function readBundledFile(repoPath: string): string {
  return fs.readFileSync(localSourcePath(BUNDLED_SOURCE_DIR, repoPath, "the CLI package"), "utf8");
}

export function copyBundledSource(repoPath: string, dest: string): void {
  copyDir(localSourcePath(BUNDLED_SOURCE_DIR, repoPath, "the CLI package"), dest);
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

function copyDir(from: string, to: string) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const gitDir = path.join(from, ".git");
  fs.cpSync(from, to, { recursive: true, filter: (src) => src !== gitDir });
}
