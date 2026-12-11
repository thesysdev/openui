// Extracts the Intelligent UI library's prompt constants (additionalRules and
// examples) into src/generated/prompt-options.json.
//
// The API route can't import @openuidev/intelligent-ui-library directly: the
// package root pulls in React components, and one of them (Svg/G) fails to
// evaluate in the server bundle. Reading the constants as JSON keeps the route
// free of React code, same as the generated spec.json next to it.
//
// Runs from `predev` / `prebuild`, like `openui generate` for the spec.
import { additionalRules, examples } from "@openuidev/intelligent-ui-library";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const out = "src/generated/prompt-options.json";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ additionalRules, examples }, null, 2) + "\n");
console.log(`Wrote ${out} (${additionalRules.length} rules, ${examples.length} examples)`);
