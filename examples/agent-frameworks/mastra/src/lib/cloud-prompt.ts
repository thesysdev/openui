import { generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";
import { readFileSync } from "fs";
import { join } from "path";

/** Load the generated Intelligent UI spec and build the system prompt from it. */
export function cloudInstructions(extra?: string): string {
  // The generated spec carries the library and its prompt options. generateSystemPrompt takes
  // them separately.
  const { promptOptions, ...library } = JSON.parse(
    readFileSync(join(process.cwd(), "src/generated/spec.json"), "utf-8"),
  ) as LibrarySpec & { promptOptions?: PromptOptions };
  const prompt = generateSystemPrompt({ library, promptOptions });
  return extra ? `${prompt}\n\n${extra}` : prompt;
}
