import type { ModelOption } from "@openuidev/react-ui";

export const DEFAULT_MODEL = "google/gemini-3.6-flash-free";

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

// The app's model menu, a curated subset of https://www.openui.com/cloud/gateway/models.
// `group` drives the dropdown sections, in this order.
export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: "google/gemini-4-neon-free",
    name: "Gemini 4 Neon",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },
  {
    id: "google/gemini-4-hydrogen-free",
    name: "Gemini 4 Hydrogen",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },
  {
    id: "google/gemini-4-carbon-free",
    name: "Gemini 4 Carbon",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },
  {
    id: "google/gemini-3.6-flash-free",
    name: "Gemini 3.6 Flash",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },
  {
    id: "google/gemini-3.5-flash-free",
    name: "Gemini 3.5 Flash",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },
  {
    id: "google/gemini-3.1-pro-free",
    name: "Gemini 3.1 Pro",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },
  {
    id: "google/gemini-3.1-flash-lite-free",
    name: "Gemini 3.1 Flash Lite",
    group: "Included",
    badge: "Free",
    logo: logo.google,
  },

  { id: "openai/gpt-6.2-astra", name: "GPT-6.2 Astra", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-6.2-sol", name: "GPT-6.2 Sol", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.6-cyber", name: "GPT-5.6 Cyber", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-6.1-terra", name: "GPT-6.1 Terra", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-6.1-sol", name: "GPT-6.1 Sol", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-6-luna", name: "GPT-6 Luna", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-6-sol", name: "GPT-6 Sol", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-6-astra", name: "GPT-6 Astra", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.6-luna", name: "GPT-5.6 Luna", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.6-terra", name: "GPT-5.6 Terra", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.6-sol", name: "GPT-5.6 Sol", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.5", name: "GPT-5.5", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.4-nano", name: "GPT-5.4 Nano", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.4-mini", name: "GPT-5.4 Mini", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.4", name: "GPT-5.4", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.2", name: "GPT-5.2", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5.1", name: "GPT-5.1", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5", name: "GPT-5", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5-mini", name: "GPT-5 Mini", group: "OpenAI", logo: logo.openai },
  { id: "openai/gpt-5-nano", name: "GPT-5 Nano", group: "OpenAI", logo: logo.openai },
  { id: "openai/o3", name: "o3", group: "OpenAI", logo: logo.openai },

  {
    id: "anthropic/claude-haiku-5.5",
    name: "Claude Haiku 5.5",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-sonnet-5.5",
    name: "Claude Sonnet 5.5",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-opus-5.5",
    name: "Claude Opus 5.5",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-opus-5",
    name: "Claude Opus 5",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-sonnet-5",
    name: "Claude Sonnet 5",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-opus-4.8",
    name: "Claude Opus 4.8",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-opus-4.7",
    name: "Claude Opus 4.7",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-sonnet-4.6",
    name: "Claude Sonnet 4.6",
    group: "Anthropic",
    logo: logo.anthropic,
  },
  {
    id: "anthropic/claude-opus-4.6",
    name: "Claude Opus 4.6",
    group: "Anthropic",
    logo: logo.anthropic,
  },

  { id: "google/gemini-4-neon", name: "Gemini 4 Neon", group: "Google", logo: logo.google },
  { id: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen", group: "Google", logo: logo.google },
  { id: "google/gemini-4-carbon", name: "Gemini 4 Carbon", group: "Google", logo: logo.google },
  { id: "google/gemini-4-argon", name: "Gemini 4 Argon", group: "Google", logo: logo.google },
  { id: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash", group: "Google", logo: logo.google },
  { id: "google/gemini-3.7-flash", name: "Gemini 3.7 Flash", group: "Google", logo: logo.google },
  { id: "google/gemini-3.6-flash", name: "Gemini 3.6 Flash", group: "Google", logo: logo.google },
  {
    id: "google/gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash Lite",
    group: "Google",
    logo: logo.google,
  },
  { id: "google/gemini-3.5-flash", name: "Gemini 3.5 Flash", group: "Google", logo: logo.google },
];

const MODEL_IDS = new Set(MODEL_OPTIONS.map((model) => model.id));

/** Absent → default; unknown → null (the route rejects it). */
export function resolveRequestedModel(model: unknown): string | null {
  if (model === undefined || model === null || model === "") return DEFAULT_MODEL;
  return typeof model === "string" && MODEL_IDS.has(model) ? model : null;
}
