import type { ModelOption } from "@openuidev/react-ui";

export const DEFAULT_MODEL = "google/gemini-3.6-flash-free";

// OpenUI Gateway serves OpenRouter's catalog; https://www.openui.com/cloud/gateway/models lists the
// same models.
const MODELS_URL = "https://openrouter.ai/api/v1/models";

// Per-model { light, dark } logo pairs — the switcher swaps them by theme.
const logo = {
  anthropic: {
    light: <img src="/logos/anthropic-light.svg" alt="" />,
    dark: <img src="/logos/anthropic-dark.svg" alt="" />,
  },
  openai: {
    light: <img src="/logos/openai-light.svg" alt="" />,
    dark: <img src="/logos/openai-dark.svg" alt="" />,
  },
  google: {
    light: <img src="/logos/google-light.svg" alt="" />,
    dark: <img src="/logos/google-dark.svg" alt="" />,
  },
};

// Promotionally free on OpenUI Gateway. They aren't in OpenRouter's catalog, so they're listed here.
const FREE_MODELS: ModelOption[] = [
  { id: "google/gemini-4-neon-free", name: "Gemini 4 Neon" },
  { id: "google/gemini-4-hydrogen-free", name: "Gemini 4 Hydrogen" },
  { id: "google/gemini-4-carbon-free", name: "Gemini 4 Carbon" },
  { id: "google/gemini-3.6-flash-free", name: "Gemini 3.6 Flash" },
  { id: "google/gemini-3.5-flash-free", name: "Gemini 3.5 Flash" },
  { id: "google/gemini-3.1-pro-free", name: "Gemini 3.1 Pro" },
  { id: "google/gemini-3.1-flash-lite-free", name: "Gemini 3.1 Flash Lite" },
].map((model) => ({ ...model, group: "Included", badge: "Free", logo: logo.google }));

// `group` drives the dropdown sections, in this order.
const PROVIDERS = [
  { prefix: "openai/", group: "OpenAI", logo: logo.openai },
  { prefix: "anthropic/", group: "Anthropic", logo: logo.anthropic },
  { prefix: "google/gemini", group: "Google", logo: logo.google },
];

type OpenRouterModel = {
  id: string;
  name: string;
  architecture?: { output_modalities?: string[] };
};

// Drops batch variants, "-latest" aliases, OpenAI pro/chat/codex/oss variants, Claude Mythos and
// Fable, and models that can output images or audio.
function isListed(model: OpenRouterModel) {
  return (
    !model.id.endsWith(":batch") &&
    !model.id.endsWith("-latest") &&
    !/^openai\/(.+-pro$|gpt-oss|.*(chat|codex))/.test(model.id) &&
    !/^anthropic\/claude-(mythos|fable)/.test(model.id) &&
    (model.architecture?.output_modalities ?? []).every((modality) => modality === "text")
  );
}

/** The model menu: the free models, then OpenAI, Anthropic, and Google, refreshed hourly. */
export async function loadModelOptions(): Promise<ModelOption[]> {
  try {
    const res = await fetch(MODELS_URL, { next: { revalidate: 3600 } });
    if (!res.ok) return FREE_MODELS;
    const { data } = (await res.json()) as { data: OpenRouterModel[] };
    const listed = data.filter(isListed);
    return [
      ...FREE_MODELS,
      ...PROVIDERS.flatMap(({ prefix, group, logo }) =>
        listed
          .filter((model) => model.id.startsWith(prefix))
          // OpenRouter prefixes names with the provider, e.g. "OpenAI: GPT-5.5".
          .map((model) => ({
            id: model.id,
            name: model.name.replace(/^[^:]+:\s*/, ""),
            group,
            logo,
          })),
      ),
    ];
  } catch {
    return FREE_MODELS;
  }
}

/** Absent → default; unknown → null (the route rejects it). */
export async function resolveRequestedModel(model: unknown): Promise<string | null> {
  if (model === undefined || model === null || model === "") return DEFAULT_MODEL;
  if (typeof model !== "string") return null;
  const models = await loadModelOptions();
  return models.some((option) => option.id === model) ? model : null;
}
