import { generateSystemPrompt } from "@openuidev/svelte-lang";
import { library, promptOptions } from "$lib/openui/library";

/** Wrap the component library in Cloud's managed prompt block. */
export function cloudInstructions(extra?: string): string {
  // `openui generate` cannot load .svelte files, so the spec comes from the library itself.
  return generateSystemPrompt({
    cloud: true,
    library: library.toSpec(),
    promptOptions,
    ...(extra ? { instructions: extra } : {}),
  });
}
