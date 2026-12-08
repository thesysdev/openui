/**
 * Web and image search through the OpenUI Gateway Search API
 * (https://www.openui.com/docs/gateway/api/web-search). Searches use credits,
 * also with BYOK. Like get-weather, each framework wraps these two tools.
 */

const SEARCH_URL = "https://api.thesys.dev/v1/search";

/** Shared tool metadata used by the framework adapters. */
export const searchWebTool = {
  name: "search_web",
  description:
    "Search the web for current or factual information: news, prices, docs, people, places. " +
    "Cite the URLs of the results you use.",
};

export const searchImagesTool = {
  name: "search_images",
  description:
    "Search for images of a subject. Use when a photo would help the answer, and show the " +
    "returned image_url with a link to its page_url.",
};

type Ctx = { signal?: AbortSignal };

async function search(kind: "web" | "images", query: string, ctx: Ctx) {
  const apiKey = process.env.THESYS_API_KEY;
  if (!apiKey) throw new Error("THESYS_API_KEY is not set");
  const res = await fetch(`${SEARCH_URL}/${kind}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, num_results: 5 }),
    signal: ctx.signal,
  });
  const body = (await res.json().catch(() => ({}))) as {
    results?: Record<string, unknown>[];
    error?: { message?: string };
  };
  if (!res.ok) throw new Error(body.error?.message ?? `Search failed with ${res.status}`);
  return body.results ?? [];
}

function parseQuery(argsJson: string): string | null {
  try {
    const { query } = JSON.parse(argsJson || "{}") as { query?: unknown };
    return typeof query === "string" && query.trim() ? query.trim() : null;
  } catch {
    return null;
  }
}

async function run(
  kind: "web" | "images",
  argsJson: string,
  ctx: Ctx,
  pick: (result: Record<string, unknown>) => Record<string, unknown>,
): Promise<string> {
  const query = parseQuery(argsJson);
  if (!query) return JSON.stringify({ error: "query is required" });
  try {
    return JSON.stringify((await search(kind, query, ctx)).map(pick));
  } catch (err) {
    return JSON.stringify({
      error: `Search failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

export const executeSearchWeb = (argsJson: string, ctx: Ctx = {}) =>
  run("web", argsJson, ctx, ({ title, url, text }) => ({
    title,
    url,
    text: typeof text === "string" ? text.slice(0, 1500) : undefined,
  }));

export const executeSearchImages = (argsJson: string, ctx: Ctx = {}) =>
  run("images", argsJson, ctx, ({ title, image_url, thumbnail_url, page_url }) => ({
    title,
    image_url: image_url ?? thumbnail_url,
    page_url,
  }));
