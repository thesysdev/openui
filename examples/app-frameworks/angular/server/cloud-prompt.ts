import { createLibrary, defineComponent, generateSystemPrompt } from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import { definitions, promptOptions } from "../src/app/openui/definitions.ts";

// Plain Node cannot load Angular components (nor can `openui generate`): the prompt only needs
// names, props and descriptions.
const library = createLibrary({
  root: "Stack",
  components: Object.values(definitions).map(
    (definition: { name: string; description: string; props: z.ZodObject }) =>
      defineComponent({ ...definition, component: class {} }),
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
