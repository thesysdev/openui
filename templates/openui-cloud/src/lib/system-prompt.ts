import librarySpec from "@/generated/spec.json";
import { generateSystemPrompt } from "@openuidev/lang-core";

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec;

// Fast models tend to call one tool and answer; ask for every lookup the answer needs first.
const TOOL_RULE =
  "Before answering, call every tool the answer needs, in parallel when you can: image_search whenever the user wants to see something or a real photo would help, web_search for current or factual details, get_weather for weather. Use the returned images and sources in the answer.";

export const systemPrompt = generateSystemPrompt({
  cloud: true,
  library,
  promptOptions: {
    ...promptOptions,
    additionalRules: [...promptOptions.additionalRules, TOOL_RULE],
  },
});
