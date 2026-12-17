import { BASE_URL } from "./site-url";

/**
 * Checks whether an HTTP Accept header requests `text/markdown` with a non-zero quality value.
 */
export function acceptsMarkdown(acceptHeader: string | null): boolean {
  if (!acceptHeader) return false;

  for (const rawRange of acceptHeader.split(",")) {
    const [rawMediaType, ...params] = rawRange.trim().toLowerCase().split(";");
    if (rawMediaType?.trim() !== "text/markdown") continue;

    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    if (!qParam) return true;

    const q = Number(qParam.slice(2));
    if (!Number.isNaN(q) && q > 0) return true;
  }

  return false;
}

/**
 * Normalizes a requested path for safe display in Markdown error responses.
 */
export function normalizeNotFoundPath(rawPath: string | null | undefined): string {
  if (!rawPath) return "/";
  const trimmed = rawPath.trim();
  if (!trimmed) return "/";
  const cleaned = trimmed.replace(/[\r\n`]/g, "");
  return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
}

/**
 * Builds a concise, agent-readable Markdown 404 body with links to discovery resources.
 */
export function buildMarkdownNotFoundBody(rawPath?: string | null): string {
  const pathname = normalizeNotFoundPath(rawPath);
  const docsUrl = new URL("/docs", BASE_URL).toString();
  const llmsUrl = new URL("/llms.txt", BASE_URL).toString();
  const llmsFullUrl = new URL("/llms-full.txt", BASE_URL).toString();
  const sitemapUrl = new URL("/sitemap.xml", BASE_URL).toString();
  const openApiUrl = new URL("/openapi.json", BASE_URL).toString();

  return [
    "# 404 — Page Not Found",
    "",
    `The requested path \`${pathname}\` does not exist on OpenUI (${BASE_URL}).`,
    "",
    "## Helpful Resources",
    "",
    `- [OpenUI Documentation](${docsUrl}): Guides, component references, and OpenUI Lang specification.`,
    `- [LLMs Index (llms.txt)](${llmsUrl}): Machine-readable index of all documentation and benchmark links.`,
    `- [Full Documentation (llms-full.txt)](${llmsFullUrl}): Complete OpenUI documentation in plain text.`,
    `- [XML Sitemap](${sitemapUrl}): Full list of canonical pages on openui.com.`,
    `- [OpenAPI Specification](${openApiUrl}): Machine-readable API surface and error schemas.`,
    "",
  ].join("\n");
}

/**
 * Creates an HTTP 404 Response with `Content-Type: text/markdown; charset=utf-8`.
 */
export function createMarkdownNotFoundResponse(
  rawPath?: string | null,
  method: string = "GET",
): Response {
  const body = method.toUpperCase() === "HEAD" ? null : buildMarkdownNotFoundBody(rawPath);
  return new Response(body, {
    status: 404,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      "Cache-Control": "no-store",
    },
  });
}
