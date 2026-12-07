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

const returnForm = `// User: I want to return something
root = Card([Title("Request a return", "md"), returnForm])
returnForm = Form([Input($orderId, "Order ID", "text", null, {required: true}), Select($reason, ["Damaged", "Wrong item", "No longer needed"], "Reason", "Choose a reason", {required: true}), Button("Submit return", @ToAssistant("Request a return"))])
$orderId = ""
$reason = ""`;

export function systemPrompt(): string {
  const today = new Date().toISOString().slice(0, 10);
  return generateSystemPrompt({
    library: spec,
    promptOptions: {
      tools: spec.tools ?? [],
      toolExamples: [returnForm],
      additionalRules: [
        `Today is ${today}.`,
        "When a user wants to return an item, use the return-form example. Ask only for the order ID and reason in that form.",
      ],
    },
  });
}
