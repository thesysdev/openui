const assert = require("node:assert/strict");
const test = require("node:test");

const { runGenerateApiKey } = require("../dist/commands/generate-api-key/run.js");
const {
  Authenticator,
  BrowserLaunchError,
  SignInTimeoutError,
} = require("../dist/lib/auth/authenticator.js");
const telemetry = require("../dist/lib/telemetry.js");

const nonInteractive = { cwd: process.cwd(), detectedInteractive: false, canPrompt: false };

test.beforeEach((t) => {
  const browser = process.env.BROWSER;
  process.env.BROWSER = "test-browser";
  t.after(() => {
    if (browser === undefined) delete process.env.BROWSER;
    else process.env.BROWSER = browser;
  });
  t.mock.method(Authenticator.prototype, "initialize", async () => {});
});

test("a local shell without a TTY or known agent gets one sign-in attempt", async (t) => {
  t.mock.method(telemetry, "isCi", () => false);
  const authenticate = t.mock.method(Authenticator.prototype, "authenticate", async () => {
    throw new SignInTimeoutError();
  });

  await assert.rejects(runGenerateApiKey({}, nonInteractive), {
    errorCode: "OIDC_TIMEOUT",
    message:
      /timed out after 10 minutes[\s\S]*> (npx|pnpm dlx|yarn dlx|bunx) @openuidev\/cli@latest generate-api-key/,
  });
  assert.equal(authenticate.mock.callCount(), 1);
});

test("a failed browser launch points a non-TTY caller to the local command", async (t) => {
  t.mock.method(telemetry, "isCi", () => false);
  const authenticate = t.mock.method(Authenticator.prototype, "authenticate", async () => {
    throw new BrowserLaunchError();
  });

  await assert.rejects(runGenerateApiKey({ file: ".env.local" }, nonInteractive), {
    errorCode: "INTERACTIVE_REQUIRED",
    message: /local terminal[\s\S]*generate-api-key --file \.env\.local/,
  });
  assert.equal(authenticate.mock.callCount(), 1);
});

test("CI skips sign-in even with a configured browser", async (t) => {
  t.mock.method(telemetry, "isCi", () => true);
  await assert.rejects(runGenerateApiKey({}, nonInteractive), {
    errorCode: "INTERACTIVE_REQUIRED",
  });
  assert.equal(Authenticator.prototype.initialize.mock.callCount(), 0);
});
