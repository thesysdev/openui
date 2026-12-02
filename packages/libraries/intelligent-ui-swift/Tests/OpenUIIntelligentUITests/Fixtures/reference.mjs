// The reference for this package: upstream's Intelligent UI library (packages/libraries/intelligent-ui).
// `node reference.mjs` (after `pnpm --filter @openuidev/intelligent-ui-library build`) writes the
// spec and system prompt the Swift library must equal: expected-spec.json and expected-prompt.txt.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const require = createRequire(new URL("../../../../intelligent-ui/package.json", import.meta.url).pathname);
const { library, promptOptions } = require("./dist/index.cjs");
const { generateSystemPrompt } = require("@openuidev/react-lang");

const spec = library.toSpec();
writeFileSync(new URL("./expected-spec.json", import.meta.url), JSON.stringify(spec, null, 2) + "\n");
writeFileSync(new URL("./expected-prompt.txt", import.meta.url), generateSystemPrompt({ library: spec, promptOptions }));
console.log(Object.keys(spec.components).length, "components,", Object.keys(spec.functions ?? {}).length, "functions");
