const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const { spawnSync } = childProcess;
const { EventEmitter } = require("node:events");
const { test } = require("node:test");

const { checkoutSource, fetchSourceFile } = require("../dist/lib/checkout.js");

test("backoff keeps a CLI subprocess alive until its next attempt", () => {
  const child = spawnSync(
    process.execPath,
    [
      "-e",
      `
      const { withRetry } = require(${JSON.stringify(require.resolve("../dist/lib/retry.js"))});
      const { CreateError } = require(${JSON.stringify(require.resolve("../dist/lib/errors.js"))});
      withRetry("Checkout", async (attempt) => {
        if (attempt === 1) throw new CreateError("source_checkout", "temporary", "network");
        return attempt;
      }, { baseDelayMs: 20 }).then((attempt) => console.log("Completed attempt " + attempt));
    `,
    ],
    { encoding: "utf8", timeout: 10_000 },
  );

  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /Completed attempt 2/);
});

test("a local Git init error is not retried or reported as a network failure", () => {
  const child = spawnSync(
    process.execPath,
    [
      "-e",
      `
      const { checkoutSource } = require(${JSON.stringify(require.resolve("../dist/lib/checkout.js"))});
      checkoutSource("templates/openui-cloud").catch((error) => {
        console.error(error.errorClass, error.errorCode, error.message);
        process.exitCode = 1;
      });
    `,
    ],
    {
      encoding: "utf8",
      timeout: 10_000,
      env: {
        ...process.env,
        OPENUI_DEBUG: "0",
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "init.defaultBranch",
        GIT_CONFIG_VALUE_0: "bad..branch",
      },
    },
  );

  assert.ifError(child.error);
  assert.equal(child.status, 1, child.stderr);
  assert.match(child.stderr, /process GIT_COMMAND_FAILED git init failed:/);
  assert.doesNotMatch(child.stderr, /retrying|check your network/i);
});

for (const [diagnostic, retryable] of [
  ["gnutls_handshake() failed: The TLS connection was non-properly terminated.", true],
  ["The requested URL returned error: 429", true],
  ["The requested URL returned error: 403", false],
  ["Authentication failed for the remote", false],
]) {
  test(`Git fetch retry policy: ${diagnostic}`, async (t) => {
    let fetchCalls = 0;
    t.mock.method(childProcess, "spawn", (_command, args) => {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      queueMicrotask(() => {
        if (args[0] === "fetch") {
          const error = ++fetchCalls === 1 ? diagnostic : "Repository not found";
          child.stderr.emit("data", Buffer.from(`fatal: ${error}\n`));
          child.emit("close", 128);
        } else {
          child.emit("close", 0);
        }
      });
      return child;
    });

    const retries = [];
    await assert.rejects(
      checkoutSource("", {
        repo: { owner: "example", name: "repo" },
        onRetry: ({ error }) => retries.push(error),
      }),
      (error) => {
        assert.equal(error.errorCode, "GIT_COMMAND_FAILED");
        assert.doesNotMatch(error.message, /check your network/i);
        return true;
      },
    );
    assert.equal(fetchCalls, retryable ? 2 : 1);
    assert.equal(retries.length, retryable ? 1 : 0);
    if (retryable) {
      assert.equal(retries[0].errorCode, "CHECKOUT_FAILED");
      assert.match(retries[0].message, /check your network/i);
    }
  });
}

for (const status of [403, 404, 408, 429, 503]) {
  test(`raw HTTP ${status} has the expected retry policy`, async (t) => {
    const previousDebug = process.env.OPENUI_DEBUG;
    process.env.OPENUI_DEBUG = "0";
    t.after(() => {
      if (previousDebug === undefined) delete process.env.OPENUI_DEBUG;
      else process.env.OPENUI_DEBUG = previousDebug;
    });
    const retryable = status === 408 || status === 429 || status >= 500;
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () =>
      ++calls === 1 ? new Response(null, { status }) : new Response("content"),
    );

    const result = fetchSourceFile("templates.json");
    if (retryable) {
      assert.deepEqual(await result, { content: "content" });
    } else {
      await assert.rejects(result, {
        errorClass: status === 404 ? "filesystem" : "process",
        errorCode: status === 404 ? "SOURCE_MISSING" : "CHECKOUT_FAILED",
      });
    }
    assert.equal(calls, retryable ? 2 : 1);
  });
}
