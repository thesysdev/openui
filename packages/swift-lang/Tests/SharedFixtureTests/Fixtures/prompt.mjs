// Prints lang-core's system prompt (react-lang's generateSystemPrompt, as reference.mjs makes it)
// for the spec JSON in argv[2]: `node prompt.mjs <spec.json> <react-lang package dir's parent package.json>`.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(process.argv[3]);
const { generateSystemPrompt } = require("@openuidev/react-lang");
const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
process.stdout.write(generateSystemPrompt({ library: spec, promptOptions: { tools: spec.tools } }));
