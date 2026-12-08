import { invalidInput, invalidResponse, OpenUIApiError } from "../core/errors";
import { isRecord } from "../core/guards";
import type { CloudApi } from "../core/http";
import type { RequestOptions } from "../core/resource";
import { callSignal, dualSchema, missing, stringProperty, type ToolSchema } from "../core/tools";

export interface SearchImagesParams {
  /** What to search for, up to 2,048 characters. */
  query: string;
  /** 1 to 10. Default: 5. */
  numResults?: number;
}

export interface SearchWebParams extends SearchImagesParams {
  /** Only results from these domains, such as `["openui.com"]`. */
  includeDomains?: string[];
  /** A two-letter country code, such as `"US"`, to favour local results. */
  userLocation?: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  /** The page's text. */
  text?: string;
  publishedDate?: string;
  author?: string;
  image?: string;
  favicon?: string;
}

export interface ImageSearchResult {
  title: string;
  imageUrl: string;
  /** The page the image is on. */
  pageUrl: string;
  /** The site's name. */
  source: string;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
  mimeType?: string;
}

export interface SearchResponse<Result> {
  query: string;
  results: Result[];
}

/** A search tool for agent frameworks; also an AI SDK tool as is. */
export interface SearchTool {
  name: string;
  description: string;
  inputSchema: ToolSchema;
  /** Resolves with the results as JSON, for the model. Throws a sentence for the model. */
  execute(input: Record<string, unknown>, callContext?: unknown): Promise<string>;
}

/** A type, not an interface, so it fits `Record<string, Tool>` parameters such as the AI SDK's `tools`. */
export type SearchTools = Record<"search_web" | "search_images", SearchTool>;

export interface SearchToolsOptions {
  /** Results per search, 1 to 10. Default: 5. */
  numResults?: number;
  /** Cancels the tools' calls, as well as the framework's own signal. */
  signal?: AbortSignal;
}

/** Web and image search through the Gateway. Each search uses credits, also with BYOK. */
export interface Search {
  web(params: SearchWebParams, options?: RequestOptions): Promise<SearchResponse<WebSearchResult>>;
  images(
    params: SearchImagesParams,
    options?: RequestOptions,
  ): Promise<SearchResponse<ImageSearchResult>>;
  /** `search_web` and `search_images`, for your agent. */
  tools(options?: SearchToolsOptions): SearchTools;
}

/** The text the model reads, per page. */
const TEXT_LIMIT = 1500;

const DESCRIPTIONS = {
  search_web:
    "Search the web for current or factual information: news, prices, docs, people, places. Cite the URLs of the results you use.",
  search_images:
    "Search for images of a subject. Use when a photo would help the answer, and show the returned imageUrl with a link to its pageUrl.",
} as const;

const QUERY = { query: stringProperty("What to search for.") };

const str = (value: unknown) => (typeof value === "string" ? value : undefined);
const num = (value: unknown) => (typeof value === "number" ? value : undefined);

/** `value` without its `undefined` entries. */
const defined = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

function toWebResult(row: unknown): WebSearchResult {
  if (!isRecord(row)) throw invalidResponse();
  return defined({
    title: str(row["title"]) ?? "",
    url: str(row["url"]) ?? "",
    text: str(row["text"]),
    publishedDate: str(row["published_date"]),
    author: str(row["author"]),
    image: str(row["image"]),
    favicon: str(row["favicon"]),
  });
}

function toImageResult(row: unknown): ImageSearchResult {
  if (!isRecord(row)) throw invalidResponse();
  return defined({
    title: str(row["title"]) ?? "",
    imageUrl: str(row["image_url"]) ?? str(row["thumbnail_url"]) ?? "",
    pageUrl: str(row["page_url"]) ?? "",
    source: str(row["source"]) ?? "",
    width: num(row["width"]),
    height: num(row["height"]),
    thumbnailUrl: str(row["thumbnail_url"]),
    mimeType: str(row["mime_type"]),
  });
}

function checkQuery(query: unknown) {
  if (typeof query !== "string" || !query.trim()) invalidInput("query is required");
}

export function createSearch(api: CloudApi): Search {
  async function run<Result>(
    kind: "web" | "images",
    body: Record<string, unknown>,
    toResult: (row: unknown) => Result,
    signal?: AbortSignal,
  ): Promise<SearchResponse<Result>> {
    checkQuery(body["query"]);
    const response = await api.send("POST", `/v1/search/${kind}`, { body: defined(body), signal });
    if (!Array.isArray(response["results"])) throw invalidResponse();
    return {
      query: str(response["query"]) ?? (body["query"] as string),
      results: response["results"].map(toResult),
    };
  }

  const search: Search = {
    web: ({ query, numResults, includeDomains, userLocation }, options) =>
      run(
        "web",
        {
          query,
          num_results: numResults,
          include_domains: includeDomains,
          user_location: userLocation,
        },
        toWebResult,
        options?.signal,
      ),
    images: ({ query, numResults }, options) =>
      run("images", { query, num_results: numResults }, toImageResult, options?.signal),
    tools: (options = {}) => {
      const tool = (
        name: keyof SearchTools,
        find: (query: string, signal?: AbortSignal) => Promise<unknown[]>,
      ): SearchTool => ({
        name,
        description: DESCRIPTIONS[name],
        inputSchema: dualSchema(QUERY),
        execute: async (input, callContext) => {
          if (missing(input, ["query"]).length)
            throw new OpenUIApiError("query is required.", "invalid_input", 400);
          const query = (input["query"] as string).trim();
          return JSON.stringify(await find(query, callSignal(options.signal, callContext)));
        },
      });
      const numResults = options.numResults;
      return {
        search_web: tool("search_web", async (query, signal) =>
          (await search.web({ query, numResults }, { signal })).results.map(
            ({ title, url, text }) => ({ title, url, text: text?.slice(0, TEXT_LIMIT) }),
          ),
        ),
        search_images: tool("search_images", async (query, signal) =>
          (await search.images({ query, numResults }, { signal })).results.map(
            ({ title, imageUrl, pageUrl }) => ({ title, imageUrl, pageUrl }),
          ),
        ),
      };
    },
  };
  return search;
}
