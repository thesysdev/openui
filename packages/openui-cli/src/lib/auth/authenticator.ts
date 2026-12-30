import http from "node:http";

// openid-client's Configuration type is ESM-only; keep it opaque in this CJS build.
type Configuration = any;

/** How long a sign-in link works. */
export const SIGN_IN_MINUTES = 10;

export interface AuthConfig {
  issuerUrl: string;
  clientId: string;
  redirectUri?: string;
  scopes?: string[];
  /** A terminal user can open the printed URL if the browser fails to launch. */
  allowManualFallback: boolean;
}

export class BrowserLaunchError extends Error {}

export class SignInTimeoutError extends Error {
  constructor() {
    super(`Sign-in timed out after ${SIGN_IN_MINUTES} minutes. Close the expired tab.`);
  }
}

export interface AuthResult {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  userInfo?: Record<string, unknown>;
}

const SUCCESS_HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signed in</title><style>:root{--bg:oklch(0.97 0 89.876);--card:oklch(1 0 89.876);--fg:oklch(0 0 0);--fg2:oklch(0 0 0/.5);--line:oklch(0 0 0/.06);--shadow:0 4px 6px -2px oklch(0 0 0/.025),0 2px 2px -2px oklch(0 0 0/.05)}@media(prefers-color-scheme:dark){:root{--bg:#0b0b0f;--card:oklch(0.269 0 89.876);--fg:oklch(1 0 89.876);--fg2:oklch(1 0 89.876/.5);--line:oklch(1 0 89.876/.12);--shadow:0 4px 10px oklch(0 0 0/.5)}}*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg);font-family:"Inter","Segoe UI",system-ui,Arial,sans-serif;-webkit-font-smoothing:antialiased}.card{width:100%;max-width:400px;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);padding:32px;text-align:center}.mark{width:48px;height:48px;margin:0 auto 20px;border-radius:999px;display:grid;place-items:center}.mark svg{width:24px;height:24px;stroke-width:2.25;fill:none;stroke-linecap:round;stroke-linejoin:round}h1{margin:0 0 6px;font-size:19px;font-weight:600;letter-spacing:-.01em}p{margin:0;font-size:14px;line-height:1.55;color:var(--fg2)}.detail{margin-top:16px;padding:10px 12px;background:var(--bg);border:1px solid var(--line);border-radius:8px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--fg2);text-align:left;word-break:break-word}.next{margin-top:18px;padding-top:16px;border-top:1px solid var(--line);font-size:13px;color:var(--fg2)}code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:1px 5px;color:var(--fg)}.mark{background:oklch(0.627 0.17 149.214/.10)}.mark svg{stroke:oklch(0.627 0.17 149.214)}@media(prefers-color-scheme:dark){.mark{background:oklch(0.627 0.17 149.214/.18)}}</style></head><body><main class="card"><div class="mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></div><h1>Signed in</h1><p>Your OpenUI Cloud API key has been created.</p><div class="next">You can close this tab and return to your terminal.</div></main></body></html>`;

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const errorHtml = (msg: string) =>
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign-in failed</title><style>:root{--bg:oklch(0.97 0 89.876);--card:oklch(1 0 89.876);--fg:oklch(0 0 0);--fg2:oklch(0 0 0/.5);--line:oklch(0 0 0/.06);--shadow:0 4px 6px -2px oklch(0 0 0/.025),0 2px 2px -2px oklch(0 0 0/.05)}@media(prefers-color-scheme:dark){:root{--bg:#0b0b0f;--card:oklch(0.269 0 89.876);--fg:oklch(1 0 89.876);--fg2:oklch(1 0 89.876/.5);--line:oklch(1 0 89.876/.12);--shadow:0 4px 10px oklch(0 0 0/.5)}}*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg);font-family:"Inter","Segoe UI",system-ui,Arial,sans-serif;-webkit-font-smoothing:antialiased}.card{width:100%;max-width:400px;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);padding:32px;text-align:center}.mark{width:48px;height:48px;margin:0 auto 20px;border-radius:999px;display:grid;place-items:center}.mark svg{width:24px;height:24px;stroke-width:2.25;fill:none;stroke-linecap:round;stroke-linejoin:round}h1{margin:0 0 6px;font-size:19px;font-weight:600;letter-spacing:-.01em}p{margin:0;font-size:14px;line-height:1.55;color:var(--fg2)}.detail{margin-top:16px;padding:10px 12px;background:var(--bg);border:1px solid var(--line);border-radius:8px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--fg2);text-align:left;word-break:break-word}.next{margin-top:18px;padding-top:16px;border-top:1px solid var(--line);font-size:13px;color:var(--fg2)}code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:1px 5px;color:var(--fg)}.mark{background:oklch(0.577 0.215 27.325/.10)}.mark svg{stroke:oklch(0.577 0.215 27.325)}@media(prefers-color-scheme:dark){.mark{background:oklch(0.577 0.215 27.325/.18)}}</style></head><body><main class="card"><div class="mark"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg></div><h1>Sign-in failed</h1><p>Your key was not created.</p><div class="detail">${escapeHtml(msg)}</div><div class="next">Return to your terminal and run <code>openui create</code> again.</div></main></body></html>`;

async function openBrowser(url: string, onFailure: () => void): Promise<void> {
  console.info("\n🌐 Opening your browser to sign in to Thesys…");
  console.info(`   If it doesn't open, visit:\n   ${url}\n`);
  console.info(`⏳ Finish signing in within ${SIGN_IN_MINUTES} minutes.`);
  try {
    const { default: open } = await import("open");
    const opener = await open(url);
    // The opener can report failure after it spawns.
    opener.once("error", onFailure);
    opener.once("exit", (code) => {
      if (code !== 0) onFailure();
    });
  } catch {
    onFailure();
  }
}

/** OAuth 2.0 + PKCE via a local loopback callback. ESM-only deps load via dynamic import(). */
export class Authenticator {
  private readonly config: AuthConfig & { redirectUri: string; scopes: string[] };
  private clientConfig?: Configuration;

  constructor(config: AuthConfig) {
    this.config = {
      redirectUri: "http://localhost:0/cb", // 0 = any free port
      scopes: ["openid", "profile", "email"],
      ...config,
    };
  }

  getClientConfig(): Configuration {
    if (!this.clientConfig) {
      throw new Error("Client not initialized. Call initialize() first.");
    }
    return this.clientConfig;
  }

  async initialize(): Promise<void> {
    const { discovery } = await import("openid-client");
    this.clientConfig = await discovery(new URL(this.config.issuerUrl), this.config.clientId);
  }

  async authenticate(): Promise<AuthResult> {
    const client = this.getClientConfig();
    const {
      randomPKCECodeVerifier,
      calculatePKCECodeChallenge,
      authorizationCodeGrant,
      buildAuthorizationUrl,
      randomState,
    } = await import("openid-client");
    // The callback must use the verifier that produced this attempt's PKCE challenge.
    // Keep it local so a retry on the same Authenticator can't overwrite it.
    const codeVerifier = randomPKCECodeVerifier();
    const codeChallenge = await calculatePKCECodeChallenge(codeVerifier);
    const expectedState = randomState();

    return new Promise<AuthResult>((resolve, reject) => {
      let waiting = true;
      let origin: string;
      const timeout = setTimeout(() => fail(new SignInTimeoutError()), SIGN_IN_MINUTES * 60 * 1000);
      const stopWaiting = () => {
        waiting = false;
        clearTimeout(timeout);
        server.close();
      };
      const fail = (error: Error) => {
        if (!waiting) return;
        stopWaiting();
        reject(error);
      };

      const server = http.createServer(async (req, res) => {
        if (!waiting || !req.url || req.url.split("?")[0] !== "/cb") {
          res.writeHead(404, { Connection: "close" });
          res.end("Not found");
          return;
        }
        // Once the browser returns, the token exchange has its own request timeout.
        stopWaiting();
        try {
          const callbackUrl = new URL(req.url, origin);
          const tokens = await authorizationCodeGrant(client, callbackUrl, {
            pkceCodeVerifier: codeVerifier,
            expectedState,
          });
          let userInfo: Record<string, unknown> | undefined;
          try {
            const claims = tokens.claims();
            if (claims) userInfo = claims as Record<string, unknown>;
          } catch {
            /* no id_token claims */
          }
          res.writeHead(200, { "Content-Type": "text/html", Connection: "close" });
          res.end(SUCCESS_HTML);
          resolve({
            accessToken: tokens.access_token ?? "",
            refreshToken: tokens.refresh_token,
            idToken: tokens.id_token,
            userInfo,
          });
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Unknown error";
          res.writeHead(200, { "Content-Type": "text/html", Connection: "close" });
          res.end(errorHtml(msg));
          reject(new Error(`Token exchange failed: ${msg}`));
        }
      });

      server.on("error", fail);

      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (!address || typeof address === "string") {
          fail(new Error("Failed to bind a local callback port."));
          return;
        }
        origin = `http://localhost:${address.port}`;
        const url = buildAuthorizationUrl(client, {
          redirect_uri: `${origin}/cb`,
          scope: this.config.scopes.join(" "),
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          state: expectedState,
        }).toString();

        void openBrowser(url, () => {
          if (!waiting) return;
          if (this.config.allowManualFallback) {
            console.info("   Couldn't open a browser here. Open the link above to continue.");
          } else {
            fail(new BrowserLaunchError("Couldn't open a browser."));
          }
        });
      });
    });
  }
}
