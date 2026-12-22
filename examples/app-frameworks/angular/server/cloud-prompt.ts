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

/** Build the system prompt from the component library. */
export function cloudInstructions(extra?: string): string {
  const prompt = generateSystemPrompt({ library: library.toSpec(), promptOptions });
  return extra ? `${prompt}\n\n${extra}` : prompt;
}
