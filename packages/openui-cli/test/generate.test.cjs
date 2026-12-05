const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { runGenerateWorker } = require("../dist/commands/generate/lib/worker-process.js");
const { cliErrorProperties } = require("../dist/lib/errors.js");

const cli = require.resolve("../dist/index.js");
const captureFailure = `
  const { context } = require(${JSON.stringify(require.resolve("../dist/lib/context.js"))});
  const { runProgram } = require(${JSON.stringify(require.resolve("../dist/program.js"))});
  context.telemetry.capture = (event, properties) => {
    if (event === "cli_generate_failed") console.error("FAILURE_EVENT " + JSON.stringify(properties));
  };
  process.argv.splice(1, 0, ${JSON.stringify(cli)});
  void runProgram();
`;

function runGenerate(t, source, options = [], capture = false) {
  const cwd = mkdtempSync(join(tmpdir(), "openui-cli-test-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, "library.ts"), source);
  const args = capture ? ["-e", captureFailure, "--"] : [cli];
  const result = spawnSync(
    process.execPath,
    [...args, "generate", "library.ts", "--spec", "--no-interactive", "--no-telemetry", ...options],
    { cwd, encoding: "utf8", timeout: 15000 },
  );
  assert.ifError(result.error);
  return { ...result, cwd };
}

test("generate writes a valid artifact larger than the old 1 MiB buffer", (t) => {
  const result = runGenerate(
    t,
    `export const library = {
      prompt: () => "prompt",
      toSpec: () => ({ data: "X".repeat(1100000) }),
      toJSONSchema: () => ({ type: "object" }),
    };`,
    ["--out", "out.json"],
  );
  assert.equal(result.status, 0, result.stderr);
  const spec = JSON.parse(readFileSync(join(result.cwd, "out.json"), "utf8"));
  assert.equal(spec.data.length, 1100000);
  assert.deepEqual(spec.schema, { type: "object" });
});

const failures = [
  {
    source: 'import x from "./private-module"; export { x };',
    diagnostic: /Could not resolve "\.\/private-module"/,
    errorClass: "generation",
    errorCode: "WORKER_BUNDLE_FAILED",
    exitCode: 41,
  },
  {
    source: 'throw new Error("private evaluation failure");',
    diagnostic: /private evaluation failure/,
    errorClass: "generation",
    errorCode: "WORKER_IMPORT_FAILED",
    exitCode: 42,
  },
  {
    source: "export const privateExport = 42;",
    diagnostic: /Found exports: privateExport/,
    errorClass: "invalid_input",
    errorCode: "WORKER_LIBRARY_NOT_FOUND",
    exitCode: 43,
  },
  {
    source: `export const library = {
      prompt: () => "",
      toSpec: () => { throw new Error("private generation failure"); },
      toJSONSchema: () => ({}),
    };`,
    diagnostic: /private generation failure/,
    errorClass: "generation",
    errorCode: "WORKER_EXECUTION_FAILED",
    exitCode: 44,
  },
  {
    source: "process.exit(37);",
    diagnostic: /Generate worker exited with code 37/,
    errorClass: "process",
    errorCode: "WORKER_NONZERO_EXIT",
    exitCode: 37,
  },
];

for (const { source, diagnostic, errorClass, errorCode, exitCode } of failures) {
  test(`generate sends only sanitized failure properties for ${errorCode}`, (t) => {
    const result = runGenerate(t, source, [], true);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, diagnostic);
    const event = result.stderr.match(/^FAILURE_EVENT (.+)$/m);
    assert.ok(event, result.stderr);
    assert.deepEqual(JSON.parse(event[1]), {
      failure_stage: "generate_worker",
      error_class: errorClass,
      error_code: errorCode,
      exit_code: exitCode,
    });
  });
}

test("generate records a worker signal", { skip: process.platform === "win32" }, (t) => {
  const result = runGenerate(t, 'process.kill(process.pid, "SIGTERM");', [], true);
  assert.equal(result.status, 1, result.stderr);
  const event = result.stderr.match(/^FAILURE_EVENT (.+)$/m);
  assert.ok(event, result.stderr);
  assert.deepEqual(JSON.parse(event[1]), {
    failure_stage: "generate_worker",
    error_class: "process",
    error_code: "WORKER_SIGNALLED",
    failure_signal: "SIGTERM",
  });
});

test("the worker differentiates a Node module load failure from a spawn failure", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "openui-worker-test-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  await assert.rejects(runGenerateWorker([join(cwd, "missing-worker.js")], cwd), (error) => {
    assert.deepEqual(cliErrorProperties(error), {
      failure_stage: "generate_worker",
      error_class: "process",
      error_code: "WORKER_MODULE_LOAD_FAILED",
      exit_code: 1,
    });
    return true;
  });
  await assert.rejects(runGenerateWorker([], join(cwd, "missing-directory")), (error) => {
    assert.deepEqual(cliErrorProperties(error), {
      failure_stage: "generate_worker",
      error_class: "process",
      error_code: "WORKER_SPAWN_FAILED",
    });
    return true;
  });
});
