/**
 * Builds the system prompt from the Android app's component library.
 *
 * openui-spec.json is exported by the app's Gradle build (`./gradlew :app:openuiExportSpec`, which
 * writes it here) and committed. It holds the library (the app's components, Intelligent UI's and
 * OrderRow, and its get_orders tool) and the app's prompt options (Intelligent UI's rules and
 * examples plus the app's own, `AppPromptOptions` in PromptOptions.kt). lang-core turns them into
 * the same prompt React would build for the same library.
 */
import type { LibrarySpec, PromptOptions, ToolSpec } from "@openuidev/lang-core";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The exported file: lang-core's LibrarySpec, the library's tools, and the prompt options.
type Spec = LibrarySpec & { tools?: ToolSpec[]; promptOptions?: PromptOptions };
const { promptOptions, ...library }: Spec = JSON.parse(
  readFileSync(join(process.cwd(), "openui-spec.json"), "utf8"),
);

export function systemPrompt(): string {
  // The one rule the server adds: the model does not know the date.
  const today = new Date().toISOString().slice(0, 10);
  return generateSystemPrompt({
    library,
    promptOptions: {
      ...promptOptions,
      tools: library.tools ?? [],
      additionalRules: [...(promptOptions?.additionalRules ?? []), `Today is ${today}.`],
    },
  });
}
