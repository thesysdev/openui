/**
 * The Gateway model list: where it comes from, which entries are listed, and how they group. Shared
 * by the page (server) and the tables (browser).
 */

export const MODELS_URL = "https://openrouter.ai/api/v1/models";

// Must match the free-model allowlist in the Billing promotion config.
export const FREE_MODELS = [
  { id: "google/gemini-4-neon-free", base: "google/gemini-4-neon" },
  { id: "google/gemini-4-hydrogen-free", base: "google/gemini-4-hydrogen" },
  { id: "google/gemini-4-carbon-free", base: "google/gemini-4-carbon" },
  { id: "google/gemini-3.6-flash-free", base: "google/gemini-3.6-flash" },
  { id: "google/gemini-3.5-flash-free", base: "google/gemini-3.5-flash" },
  { id: "google/gemini-3.1-pro-free", base: "google/gemini-3.1-pro-preview" },
  { id: "google/gemini-3.1-flash-lite-free", base: "google/gemini-3.1-flash-lite" },
];

export const PROVIDERS = [
  { group: "openai", prefix: "openai/", label: "OpenAI" },
  { group: "anthropic", prefix: "anthropic/", label: "Anthropic" },
  { group: "gemini", prefix: "google/gemini", label: "Gemini" },
] as const;

export type ModelGroup = (typeof PROVIDERS)[number]["group"] | "other";

export type Model = {
  id: string;
  name: string;
  created: number;
  context_length: number | null;
  pricing: { prompt?: string; completion?: string };
  architecture: { output_modalities: string[] };
};

// Alias IDs such as "~openai/gpt-sol-latest" carry a leading "~".
export const slugOf = (id: string) => id.replace(/^~/, "");

export const groupOf = (m: Model): ModelGroup =>
  PROVIDERS.find((p) => slugOf(m.id).startsWith(p.prefix))?.group ?? "other";

// Drops batch variants, OpenAI/Anthropic/Gemini "-latest" aliases, OpenAI pro/chat/codex/oss variants,
// and models that can output images or audio.
// OpenRouter has no field that marks these variants, so the ID is the only signal.
// OpenAI, Anthropic, and Gemini models use Zero Data Retention, except Claude Fable.
export const isZdr = (m: Model) => !m.id.includes("claude-fable");

export const isListed = (m: Model) =>
  !m.id.endsWith(":batch") &&
  !/^~?(openai\/|anthropic\/|google\/gemini).*-latest$/.test(m.id) &&
  !/^openai\/(.+-pro$|gpt-oss|.*(chat|codex))/.test(m.id) &&
  m.architecture.output_modalities.every((modality) => modality === "text");

/** The fields the tables read. OpenRouter's records are much larger; the rest stays out of the page. */
function trim(m: Model): Model {
  return {
    id: m.id,
    name: m.name,
    created: m.created,
    context_length: m.context_length,
    pricing: { prompt: m.pricing?.prompt, completion: m.pricing?.completion },
    architecture: { output_modalities: m.architecture?.output_modalities ?? [] },
  };
}

/**
 * The listed models, fetched on the server and refreshed hourly. The page's HTML then carries every
 * model: coding agents and search engines read the HTML and never run the tables' script. Null when
 * OpenRouter can't be reached; the tables then load the list in the browser, as before.
 */
export async function loadModels(): Promise<Model[] | null> {
  try {
    const res = await fetch(MODELS_URL, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const { data } = (await res.json()) as { data: Model[] };
    // The free-model table shows its base models' names and context, listed or not.
    const freeBases = new Set(FREE_MODELS.map((f) => f.base));
    return data.filter((m) => isListed(m) || freeBases.has(m.id)).map(trim);
  } catch {
    return null;
  }
}
