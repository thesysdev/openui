/**
 * The Gateway model list: where it comes from and how it groups. Shared by the page (server) and the
 * tables (browser). Read fetchModels() first.
 */

// Every model ID that Gateway accepts, free models included.
const GATEWAY_MODELS_URL = "https://api.thesys.dev/v1/models";
// Names, context windows, prices and release dates.
const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

export const PROVIDERS = [
  { group: "openai", prefix: "openai/", label: "OpenAI" },
  { group: "anthropic", prefix: "anthropic/", label: "Anthropic" },
  { group: "gemini", prefix: "google/gemini", label: "Gemini" },
] as const;

export type ModelGroup = "free" | (typeof PROVIDERS)[number]["group"] | "other";

type OpenRouterModel = {
  id: string;
  name: string;
  created: number;
  context_length: number | null;
  pricing: { prompt?: string; completion?: string };
};

/** A Gateway model. Everything but the ID and name is missing when OpenRouter doesn't list it. */
export type Model = Pick<OpenRouterModel, "id" | "name" | "pricing"> &
  Partial<Pick<OpenRouterModel, "created" | "context_length">>;

// Alias IDs such as "~openai/gpt-sol-latest" carry a leading "~".
export const slugOf = (id: string) => id.replace(/^~/, "");

// Gateway's own free models end in "-free". OpenRouter's end in ":free" and stay with their provider.
const FREE_SUFFIX = "-free";

export const groupOf = (m: Model): ModelGroup =>
  m.id.endsWith(FREE_SUFFIX)
    ? "free"
    : (PROVIDERS.find((p) => slugOf(m.id).startsWith(p.prefix))?.group ?? "other");

// OpenAI, Anthropic, and Gemini models use Zero Data Retention, except Claude Fable.
export const isZdr = (m: Model) => !m.id.includes("claude-fable");

/**
 * OpenRouter's entry for a Gateway model. It doesn't know Gateway's free models, so those use the
 * entry of their paid model, which OpenRouter may list only as a preview.
 */
function findDetails(id: string, openRouterModels: Map<string, OpenRouterModel>) {
  if (!id.endsWith(FREE_SUFFIX)) return openRouterModels.get(id);
  const paidId = id.slice(0, -FREE_SUFFIX.length);
  return openRouterModels.get(paidId) ?? openRouterModels.get(`${paidId}-preview`);
}

async function getList<T>(url: string): Promise<T[]> {
  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const { data } = (await res.json()) as { data: T[] };
  return data;
}

/** Every model Gateway accepts, with only the OpenRouter details that the tables show. */
export async function fetchModels(): Promise<Model[]> {
  const [gatewayModels, openRouterModels] = await Promise.all([
    getList<{ id: string }>(GATEWAY_MODELS_URL),
    getList<OpenRouterModel>(OPENROUTER_MODELS_URL),
  ]);
  const openRouterModelsById = new Map(openRouterModels.map((m) => [m.id, m]));
  return gatewayModels.map(({ id }) => {
    const details = findDetails(id, openRouterModelsById);
    return {
      id,
      name: details?.name ?? id,
      created: details?.created,
      context_length: details?.context_length,
      pricing: { prompt: details?.pricing.prompt, completion: details?.pricing.completion },
    };
  });
}

/**
 * The models, fetched on the server and refreshed hourly. The page's HTML then carries every model:
 * coding agents and search engines read the HTML and never run the tables' script. Null when a list
 * can't be reached; the tables then call fetchModels() in the browser.
 */
export async function loadModels(): Promise<Model[] | null> {
  try {
    return await fetchModels();
  } catch {
    return null;
  }
}
