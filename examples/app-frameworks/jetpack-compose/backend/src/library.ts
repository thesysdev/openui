/**
 * Builds the system prompt from the Android app's component library.
 *
 * openui-spec.json is exported by the app's Gradle build (`./gradlew :app:openuiExportSpec`, which
 * writes it here) and committed: it lists the app's components and its tools. lang-core turns it
 * into the same prompt React would build for the same library.
 */
import type { LibrarySpec, ToolSpec } from "@openuidev/lang-core";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// lang-core's LibrarySpec, plus the library's tools.
type Spec = LibrarySpec & { tools?: ToolSpec[] };
const spec: Spec = JSON.parse(readFileSync(join(process.cwd(), "openui-spec.json"), "utf8"));

export function systemPrompt(): string {
  const today = new Date().toISOString().slice(0, 10);
  return generateSystemPrompt({
    library: spec,
    promptOptions: {
      tools: spec.tools ?? [],
      additionalRules: [`Today is ${today}.`],
    },
  });
}
