// The reference for this package: the Intelligent UI library (packages/libraries/intelligent-ui).
// `node reference.mjs` (after `pnpm --filter @openuidev/intelligent-ui-library build`) writes the
// spec the Swift library must equal: expected-spec.json.
//
// One deliberate difference, made here so the parity tests compare everything else with the
// library's own output: the two web-view components, YouTube and HtmlView, are not part of the
// Swift library. They are removed from `components`, from their `componentGroups` entries
// ("Media and data" and "Drawing") and from `schema` (`properties`, `required` and `$defs`).
// 50 components remain.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const require = createRequire(new URL("../../../../intelligent-ui/package.json", import.meta.url).pathname);
const { library } = require("./dist/index.cjs");

const LEFT_OUT = ["YouTube", "HtmlView"];

const spec = structuredClone(library.toSpec());
for (const name of LEFT_OUT) {
  if (!(name in spec.components)) throw new Error(`the library has no ${name} component`);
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

writeFileSync(new URL("./expected-spec.json", import.meta.url), JSON.stringify(spec, null, 2) + "\n");
console.log(Object.keys(spec.components).length, "components,", Object.keys(spec.functions ?? {}).length, "functions");
