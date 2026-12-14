export const DEFAULT_MODEL = "google/gemini-4-hydrogen-free";

/** Model ids the Cloud Eve agent accepts via `OPENUI_MODEL`. */
export const MODEL_IDS = [
  "google/gemini-4-hydrogen-free",
  "google/gemini-4-neon-free",
  "google/gemini-4-carbon-free",
  "openai/gpt-6.2-astra",
  "openai/gpt-6.2-sol",
  "openai/gpt-6.1-terra",
  "openai/gpt-6.1-sol",
  "openai/gpt-6-luna",
  "openai/gpt-6-sol",
  "openai/gpt-6-astra",
  "anthropic/claude-haiku-5.5",
  "anthropic/claude-sonnet-5.5",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-opus-5",
  "anthropic/claude-sonnet-5",
  "google/gemini-4-neon",
  "google/gemini-4-hydrogen",
  "google/gemini-4-carbon",
  "google/gemini-4-argon",
] as const;

const MODEL_ID_SET = new Set<string>(MODEL_IDS);

export function resolveOpenuiModel(model: string | undefined): string {
  const resolved = model?.trim() || DEFAULT_MODEL;
  if (!MODEL_ID_SET.has(resolved)) {
    throw new Error(
      `Unknown OPENUI_MODEL "${resolved}". Use a Cloud model id such as ${DEFAULT_MODEL}.`,
    );
  }
  return resolved;
}
