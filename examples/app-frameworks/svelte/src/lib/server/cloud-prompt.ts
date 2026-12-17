import { generateSystemPrompt } from "@openuidev/svelte-lang";
import { library, promptOptions } from "$lib/openui/library";

/** Build the system prompt from the component library. */
export function cloudInstructions(extra?: string): string {
  // `openui generate` cannot load .svelte files, so the spec comes from the library itself.
  const prompt = generateSystemPrompt({ library: library.toSpec(), promptOptions });
  return extra ? `${prompt}\n\n${extra}` : prompt;
}
