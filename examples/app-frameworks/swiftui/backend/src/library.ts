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

// The return form: its submit sends the form's state back as the next user turn.
const returnFormExample = `Example 5: The user wants to return something:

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
      examples: intelligentUI.examples,
      toolExamples: [returnFormExample],
      additionalRules: [
        ...intelligentUI.additionalRules,
        `Today is ${today}.`,
        "When the user wants to return an item, show the return form: ask only for the order ID and the reason.",
      ],
    },
  });
}
