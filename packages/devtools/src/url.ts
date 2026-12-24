/** CDN location and enable check shared by the React and standalone mounts. No React imports. */

/** Major (`0`), minor (`0.1`), or exact (`0.1.0`). */
const VERSION_RE = /^\d+(\.\d+){0,2}$/;

/**
 * Normalize a CDN version pin. Returns `"latest"` when omitted/empty.
 * Returns `null` when the string is present but not a major/minor/exact pin.
 */
export function normalizeCdnVersion(version?: string): string | null {
  const trimmed = version?.trim();
  if (!trimmed) return "latest";
  return VERSION_RE.test(trimmed) ? trimmed : null;
}

const ALIAS_CACHE_MS = 5 * 60 * 1000;

/**
 * jsDelivr URL for a browser bundle (`devtools.browser.js` by default).
 * Omit `version` → `@latest`. Otherwise major (`"0"`), minor (`"0.1"`),
 * or exact (`"0.1.0"`) npm tags. Warns and returns null for any other string.
 */
export function browserBundleUrl(version?: string, file = "devtools.browser.js"): string | null {
  const tag = normalizeCdnVersion(version);
  if (tag === null) {
    console.warn(
      `[@openuidev/devtools] invalid version "${version?.trim()}" — use a major ("0"), ` +
        `minor ("0.1"), or exact ("0.1.0") pin. Widget not mounted.`,
    );
    return null;
  }
  const url = `https://cdn.jsdelivr.net/npm/@openuidev/devtools@${tag}/dist/${file}`;
  if (/^\d+\.\d+\.\d+$/.test(tag)) return url;
  return `${url}?t=${Math.floor(Date.now() / ALIAS_CACHE_MS)}`;
}

/** On unless `enabled` is false or this is a production build; never on the server. */
export function isDevtoolsEnabled(enabled: boolean | undefined): boolean {
  const isEnabled =
    enabled ?? (typeof process === "undefined" || process.env["NODE_ENV"] !== "production");
  return isEnabled && typeof document !== "undefined";
}
