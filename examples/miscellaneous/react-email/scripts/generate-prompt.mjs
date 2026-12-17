import { emailLibrary, emailPromptOptions } from "@openuidev/react-email";
import { mkdirSync, writeFileSync } from "node:fs";

// LibrarySpec from toSpec(), passed to generateSystemPrompt with the prompt options.
const library = emailLibrary.toSpec();
const promptOptions = {
  examples: emailPromptOptions.examples,
  additionalRules: emailPromptOptions.additionalRules,
};

mkdirSync("src/generated", { recursive: true });
writeFileSync("src/generated/spec.json", JSON.stringify(library, null, 2));
writeFileSync("src/generated/prompt-options.json", JSON.stringify(promptOptions, null, 2));
console.log("Generated spec.json and prompt-options.json");
