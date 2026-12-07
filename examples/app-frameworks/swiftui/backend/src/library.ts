/**
 * Builds the system prompt from the SwiftUI app's component library.
 *
 * openui-spec.json is the app library's spec, exported from the app (`OpenUI.exportSpec`, the
 * library's `specJSON`) and committed: it lists the app's components (Intelligent UI's). lang-core
 * turns it into the same prompt React would build for the same library. The rules and examples are
 * Intelligent UI's own.
 */
import type { LibrarySpec, ToolSpec } from "@openuidev/lang-core";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as intelligentUI from "./intelligent-ui-prompt";

// lang-core's LibrarySpec, plus the library's tools.
type Spec = LibrarySpec & { tools?: ToolSpec[] };
const spec: Spec = JSON.parse(readFileSync(join(process.cwd(), "openui-spec.json"), "utf8"));

export function systemPrompt(): string {
  const today = new Date().toISOString().slice(0, 10);
  return generateSystemPrompt({
    library: spec,
    promptOptions: {
      tools: spec.tools ?? [],
      examples: intelligentUI.examples,
      additionalRules: [...intelligentUI.additionalRules, `Today is ${today}.`],
    },
  });
}
