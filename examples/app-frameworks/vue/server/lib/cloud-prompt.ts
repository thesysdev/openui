import { createLibrary, defineComponent, generateSystemPrompt } from "@openuidev/vue-lang";
import type { z } from "zod/v4";
import { definitions, promptOptions } from "../../app/components/openui/definitions";

// `openui generate` cannot load .vue files: the prompt only needs names, props and descriptions.
const library = createLibrary({
  root: "Stack",
  components: Object.values(definitions).map(
    (definition: { name: string; description: string; props: z.ZodObject }) =>
      defineComponent({ ...definition, component: () => null }),
  ),
});

/** Build the system prompt from the component library. */
export function cloudInstructions(extra?: string): string {
  const prompt = generateSystemPrompt({ library: library.toSpec(), promptOptions });
  return extra ? `${prompt}\n\n${extra}` : prompt;
}
