const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  resolveDlxInvocation,
  resolveInstallPackageManager,
} = require("../dist/lib/detect-package-manager.js");

const USER_AGENT = "npm_config_user_agent";

const scenarios = [
  {
    label: "pnpm",
    userAgent: "pnpm/9.0.0 npm/? node/v24",
    name: "pnpm",
    dlxCmd: "pnpm dlx",
    installCmd: "pnpm install",
    installArgs: ["install"],
  },
  {
    label: "yarn",
    userAgent: "yarn/4.1.0 npm/? node/v24",
    name: "yarn",
    dlxCmd: "yarn dlx",
    installCmd: "yarn",
    installArgs: [],
  },
  {
    label: "yarn 1.x",
    userAgent: "yarn/1.22.19 npm/? node/v24",
    name: "yarn",
    dlxCmd: "npx",
    installCmd: "yarn",
    installArgs: [],
  },
  {
    label: "bun",
    userAgent: "bun/1.1.0 npm/? node/v24",
    name: "bun",
    dlxCmd: "bunx",
    installCmd: "bun install",
    installArgs: ["install"],
  },
  {
    label: "npm",
    userAgent: "npm/10.0.0 node/v24",
    name: "npm",
    dlxCmd: "npx",
    installCmd: "npm ci --prefer-offline --no-audit --no-fund --progress=false",
    installArgs: ["ci", "--prefer-offline", "--no-audit", "--no-fund", "--progress=false"],
  },
];

function setUserAgent(userAgent) {
  if (userAgent === undefined) delete process.env[USER_AGENT];
  else process.env[USER_AGENT] = userAgent;
}

function restoreUserAgent(t, original) {
  t.after(() => {
    if (original === undefined) delete process.env[USER_AGENT];
    else process.env[USER_AGENT] = original;
  });
}

for (const scenario of scenarios) {
  test(`resolveInstallPackageManager detects ${scenario.label}`, (t) => {
    const original = process.env[USER_AGENT];
    restoreUserAgent(t, original);
    setUserAgent(scenario.userAgent);

    const pm = resolveInstallPackageManager();

    assert.equal(pm.name, scenario.name);
    assert.equal(pm.dlxCmd, scenario.dlxCmd);
    assert.equal(pm.installCmd, scenario.installCmd);
    assert.deepEqual(pm.installArgs, scenario.installArgs);
  });
}

test("resolveInstallPackageManager falls back to npm when the user agent is unset or empty", (t) => {
  const original = process.env[USER_AGENT];
  restoreUserAgent(t, original);

  setUserAgent(undefined);
  assert.equal(resolveInstallPackageManager().name, "npm");
  assert.equal(resolveInstallPackageManager().dlxCmd, "npx");

  setUserAgent("");
  assert.equal(resolveInstallPackageManager().name, "npm");
  assert.equal(resolveInstallPackageManager().dlxCmd, "npx");
});

test("resolveDlxInvocation always uses npx", () => {
  // This is deliberately a different path from `dlxCmd`: published CLIs run
  // through npx regardless of the package manager that invoked this CLI.
  const invocation = resolveDlxInvocation("@openuidev/cli");

  assert.equal(invocation.command, "npx");
  assert.deepEqual(invocation.args, ["--yes", "@openuidev/cli"]);
  assert.deepEqual(invocation.quietArgs, ["--yes", "--quiet", "@openuidev/cli"]);
});
