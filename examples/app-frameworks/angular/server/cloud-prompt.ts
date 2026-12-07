import { createLibrary, defineComponent, generateSystemPrompt } from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import { componentSpecs } from "../src/app/openui/component-specs.ts";
import { promptOptions } from "../src/app/openui/prompt-options.ts";

// Plain Node cannot load Angular components (nor can `openui generate`): the prompt only needs
// the component specs.
const library = createLibrary({
  root: "Stack",
  components: componentSpecs.map(
    (spec: { name: string; description: string; props: z.ZodObject }) =>
      defineComponent({ ...spec, component: class {} }),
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
