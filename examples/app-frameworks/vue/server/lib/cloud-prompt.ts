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

/** Wrap the component library in Cloud's managed prompt block. */
export function cloudInstructions(extra?: string): string {
  return generateSystemPrompt({
    cloud: true,
    library: library.toSpec(),
    promptOptions,
    ...(extra ? { instructions: extra } : {}),
  });
}
