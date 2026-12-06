import { spawn } from "node:child_process";

import { type CliErrorClass, CreateError } from "../../../lib/errors";
import { WorkerExit } from "./worker-exit";

const STDERR_TAIL_LIMIT = 16 * 1024;

type WorkerResult = {
  status: number | null;
  signal: NodeJS.Signals | null;
  stderrTail: string;
  error?: NodeJS.ErrnoException;
};

function classifyWorkerFailure({
  status,
  signal,
  stderrTail,
  error,
}: WorkerResult): [CliErrorClass, string] {
  if (error) {
    if (error.code === "ETIMEDOUT") return ["process", "WORKER_TIMEOUT"];
    return ["process", "WORKER_SPAWN_FAILED"];
  }
  switch (status) {
    case WorkerExit.MissingEntry:
      return ["invalid_input", "WORKER_ENTRY_REQUIRED"];
    case WorkerExit.BundleFailed:
      return ["generation", "WORKER_BUNDLE_FAILED"];
    case WorkerExit.ImportFailed:
      return ["generation", "WORKER_IMPORT_FAILED"];
    case WorkerExit.MissingLibrary:
      return ["invalid_input", "WORKER_LIBRARY_NOT_FOUND"];
    case WorkerExit.ExecutionFailed:
      return ["generation", "WORKER_EXECUTION_FAILED"];
  }

  if (/^FATAL ERROR: .*heap out of memory/im.test(stderrTail)) {
    return ["process", "WORKER_OUT_OF_MEMORY"];
  }
  if (signal) return ["process", "WORKER_SIGNALLED"];
  if (
    /^\s*code: ['"](?:ERR_)?MODULE_NOT_FOUND['"],?\s*$/m.test(stderrTail) ||
    /^(?:Error|TypeError) \[(?:ERR_MODULE_NOT_FOUND|ERR_REQUIRE_ESM|ERR_REQUIRE_ASYNC_MODULE)\]:/m.test(
      stderrTail,
    )
  ) {
    return ["process", "WORKER_MODULE_LOAD_FAILED"];
  }
  return ["process", "WORKER_NONZERO_EXIT"];
}

export async function runGenerateWorker(args: string[], cwd: string): Promise<string> {
  const stdout: string[] = [];
  const result = await new Promise<WorkerResult>((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd,
      stdio: ["inherit", "pipe", "pipe"],
    });
    let stderrTail = "";
    let error: NodeJS.ErrnoException | undefined;

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => stdout.push(chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      process.stderr.write(chunk);
      stderrTail = (stderrTail + chunk).slice(-STDERR_TAIL_LIMIT);
    });
    child.once("error", (err: NodeJS.ErrnoException) => {
      error = err;
    });
    child.once("close", (status, signal) => resolve({ status, signal, stderrTail, error }));
  });

  if (result.status === 0 && !result.error && !result.signal) return stdout.join("");

  const [errorClass, errorCode] = classifyWorkerFailure(result);
  const message =
    result.error?.message ??
    (result.signal
      ? `Generate worker stopped by ${result.signal}.`
      : `Generate worker exited with code ${result.status}.`);
  throw new CreateError("generate_worker", message, errorClass, errorCode, {
    ...(!result.error && result.status !== null ? { exit_code: result.status } : {}),
    ...(result.signal ? { failure_signal: result.signal } : {}),
  });
}
