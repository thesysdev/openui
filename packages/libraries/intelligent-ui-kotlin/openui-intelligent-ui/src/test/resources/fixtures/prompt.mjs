// Prints lang-core's system prompt (react-lang's generateSystemPrompt, as reference.mjs makes it)
// for the Swift library's spec and prompt options:
// `node prompt.mjs <spec.json> <prompt-options.json> <react-lang package.json>`.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(process.argv[4]);
const { generateSystemPrompt } = require("@openuidev/react-lang");
const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const promptOptions = JSON.parse(readFileSync(process.argv[3], "utf8"));
process.stdout.write(generateSystemPrompt({ library: spec, promptOptions }));
