// The reference for this package: upstream's Intelligent UI library (packages/libraries/intelligent-ui).
// `node reference.mjs` (after `pnpm --filter @openuidev/intelligent-ui-library build`) writes the
// spec and system prompt the Swift library must equal: expected-spec.json and expected-prompt.txt.
//
// Two deliberate differences from upstream, made here so the parity tests still compare everything
// else with upstream's own output (the maintainer's decision: the two web-view components are out
// of the Swift library):
// - Spec: upstream's YouTube and HtmlView components are removed, from `components`, from their
//   `componentGroups` entries ("Media and data" and "Drawing") and from `schema` (`properties`,
//   `required` and `$defs`). 50 components remain.
// - Prompt options: the additional rule "Pick the medium that shows the idea: ..." loses its last
//   clause, so "...Flashcard and Celebration for learning and games; HtmlView only for a game or
//   animation that needs a loop." becomes "...Flashcard and Celebration for learning and games."
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const require = createRequire(new URL("../../../../../../intelligent-ui/package.json", import.meta.url).pathname);
const { library, promptOptions } = require("./dist/index.cjs");
const { generateSystemPrompt } = require("@openuidev/react-lang");

const LEFT_OUT = ["YouTube", "HtmlView"];
const MEDIUM_CLAUSE = "; HtmlView only for a game or animation that needs a loop.";

const spec = structuredClone(library.toSpec());
for (const name of LEFT_OUT) {
  if (!(name in spec.components)) throw new Error(`upstream has no ${name} component`);
  delete spec.components[name];
  delete spec.schema.properties[name];
  delete spec.schema.$defs[name];
}
spec.schema.required = spec.schema.required.filter((name) => !LEFT_OUT.includes(name));
for (const group of spec.componentGroups) {
  group.components = group.components.filter((name) => !LEFT_OUT.includes(name));
}
const leftover = JSON.stringify(spec).match(/YouTube|HtmlView/);
if (leftover) throw new Error(`the spec still names ${leftover[0]}`);

const rules = promptOptions.additionalRules.filter((rule) => rule.includes(MEDIUM_CLAUSE));
if (rules.length !== 1) throw new Error(`expected one rule with the HtmlView clause, found ${rules.length}`);
const options = {
  ...promptOptions,
  additionalRules: promptOptions.additionalRules.map((rule) => rule.replace(MEDIUM_CLAUSE, ".")),
};
const leftoverOption = JSON.stringify(options).match(/YouTube|HtmlView/);
if (leftoverOption) throw new Error(`the prompt options still name ${leftoverOption[0]}`);

writeFileSync(new URL("./expected-spec.json", import.meta.url), JSON.stringify(spec, null, 2) + "\n");
writeFileSync(new URL("./expected-prompt.txt", import.meta.url), generateSystemPrompt({ library: spec, promptOptions: options }));
console.log(Object.keys(spec.components).length, "components,", Object.keys(spec.functions ?? {}).length, "functions");
