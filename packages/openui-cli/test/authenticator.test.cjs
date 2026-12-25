const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

test("Authenticator binds 127.0.0.1, sends/verifies OAuth state, and escapes error HTML", () => {
  const authPath = JSON.stringify(require.resolve("../dist/lib/auth/authenticator.js"));
  const script = `
    const assert = require("node:assert/strict");
    const http = require("node:http");
    const { registerHooks } = require("node:module");
    const { EventEmitter } = require("node:events");

    const authState = { params: null, checks: null, boundAddress: null, body: "" };
    const realListen = http.Server.prototype.listen;
    http.Server.prototype.listen = function (...args) {
      const cb = args.find((a) => typeof a === "function");
      const rest = args.filter((a) => typeof a !== "function");
      return realListen.call(this, ...rest, function () {
        authState.boundAddress = this.address();
        if (cb) cb.call(this);
      });
    };

    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === "openid-client" || specifier === "open") {
          return { url: "mock:" + specifier, shortCircuit: true };
        }
        return nextResolve(specifier, context);
      },
      load(url, context, nextLoad) {
        if (url === "mock:openid-client") {
          return {
            format: "module",
            shortCircuit: true,
            source: \`
              export async function discovery() { return { ok: true }; }
              export function randomPKCECodeVerifier() { return "verifier-123"; }
              export async function calculatePKCECodeChallenge() { return "challenge-123"; }
              export function randomState() { return "state-xyz"; }
              export function buildAuthorizationUrl(_cfg, params) {
                globalThis.__authState.params = params;
                return new URL("https://issuer.example.test/authorize?" + new URLSearchParams(params));
              }
              export async function authorizationCodeGrant(_cfg, callbackUrl, checks) {
                globalThis.__authState.checks = checks;
                if (callbackUrl.searchParams.get("fail") === "1") {
                  throw new Error('<script>alert("x")</script>');
                }
                return { access_token: "tok", claims: () => ({ sub: "user-1" }) };
              }
            \`,
          };
        }
        if (url === "mock:open") {
          return {
            format: "module",
            shortCircuit: true,
            source: \`
              export default async function open(url) {
                const target = new URL(url);
                const redirect = new URL(target.searchParams.get("redirect_uri"));
                const fail = globalThis.__failCase ? "&fail=1" : "";
                globalThis.__authState.bodyPromise = fetch("http://127.0.0.1:" + redirect.port + "/cb?code=abc&state=" + target.searchParams.get("state") + fail)
                  .then((r) => r.text());
                return globalThis.__fakeOpener;
              }
            \`,
          };
        }
        return nextLoad(url, context);
      },
    });

    const { Authenticator } = require(${authPath});
    (async () => {
      for (const failCase of [false, true]) {
        authState.bodyPromise = null;
        globalThis.__authState = authState;
        globalThis.__failCase = failCase;
        const opener = new EventEmitter();
        globalThis.__fakeOpener = opener;
        const auth = new Authenticator({
          issuerUrl: "https://issuer.example.test/oidc",
          clientId: "client-1",
        });
        await auth.initialize();
        if (!failCase) {
          const result = await auth.authenticate();
          const body = await authState.bodyPromise;
          assert.ok(body.includes("Signed in"));
          assert.equal(result.accessToken, "tok");
          assert.equal(authState.boundAddress.address, "127.0.0.1");
          assert.equal(authState.params.state, "state-xyz");
          assert.equal(authState.checks.expectedState, "state-xyz");
        } else {
          await assert.rejects(() => auth.authenticate(), /Token exchange failed:/);
          const body = await authState.bodyPromise;
          assert.ok(
            body.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"),
            "Unexpected error body: " + body.slice(-300),
          );
          assert.ok(!body.includes('<script>alert("x")</script>'));
        }
      }
      console.log("OK");
    })().catch((err) => { console.error(err); process.exit(1); });
  `;

  const child = spawnSync(process.execPath, ["-e", script], {
    encoding: "utf8",
    timeout: 15_000,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr + child.stdout);
  assert.match(child.stdout, /OK/);
});
