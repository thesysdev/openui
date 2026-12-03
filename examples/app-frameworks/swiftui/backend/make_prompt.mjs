// openui-spec.json (exported by the app: `swift run ExportSpec`) -> prompt/system-prompt.txt.
//   npm install && npm run prompt
// The prompt (syntax rules, component signatures, groups, functions) comes from lang-core's
// generateSystemPrompt, with the Intelligent UI library's own prompt options. The Swift library
// leaves out the web-view components (YouTube, HtmlView), so the one rule that names HtmlView
// loses that clause. Rebuild the prompt whenever the spec changes.
import fs from "node:fs";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { promptOptions } from "@openuidev/intelligent-ui-library";

const HTML_VIEW_CLAUSE = "; HtmlView only for a game or animation that needs a loop.";
const spec = JSON.parse(fs.readFileSync(process.argv[2] ?? "openui-spec.json", "utf8"));
const options = {
  ...promptOptions,
  additionalRules: promptOptions.additionalRules.map((rule) => rule.replace(HTML_VIEW_CLAUSE, ".")),
};
const prompt = generateSystemPrompt({ library: spec, promptOptions: options });
for (const name of ["YouTube", "HtmlView"]) {
  if (prompt.includes(name)) throw new Error(`the prompt names ${name}, which the Swift library does not draw`);
}
fs.mkdirSync("prompt", { recursive: true });
fs.writeFileSync("prompt/system-prompt.txt", prompt);
console.log(`wrote prompt/system-prompt.txt (${prompt.length} chars)`);
