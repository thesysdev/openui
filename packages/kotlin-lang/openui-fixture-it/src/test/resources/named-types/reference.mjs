import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
// `node reference.mjs [dir]`: a folder whose package.json resolves @openuidev/react-lang (and through it
// lang-core and zod); by default this repository's packages/react-lang (after pnpm install and its build),
// or OPENUI_REACT_LANG.
const reactLang = process.argv[2] ?? process.env.OPENUI_REACT_LANG ?? new URL("../../../../../../react-lang", import.meta.url).pathname;
const require = createRequire(reactLang + "/package.json");
const { defineComponent, defineFunction, createLibrary, reactive, generateSystemPrompt } = require("@openuidev/react-lang");
const { tagSchemaId } = require("@openuidev/lang-core");
const { z } = require("zod");
const nil = () => null;
const Icon = defineComponent({ name: "Icon", description: "An icon.", component: nil, props: z.object({ name: z.string() }) });
const Node = z.union([Icon.ref]); // filled below
const Color = z.enum(["red", "dark-green"]); tagSchemaId(Color, "Color");
const Point = z.object({ x: z.number(), y: z.number() }); tagSchemaId(Point, "Point");
const Text = defineComponent({ name: "Text", description: "Text or children.", component: nil,
  props: z.object({ text: z.union([z.string(), z.array(Icon.ref)]), color: Color.optional() }) });
const NodeU = z.union([Text.ref, Icon.ref]); tagSchemaId(NodeU, "Node");
const Box = defineComponent({ name: "Box", description: "A box.", component: nil,
  props: z.object({ children: z.array(NodeU), background: Color.optional(), at: Point.optional(), in: z.string().optional(), trigger: z.union([z.string(), z.array(NodeU)]).optional() }) });
const Input = defineComponent({ name: "Input", description: "An input.", component: nil,
  props: z.object({ name: z.string(), value: reactive(z.union([z.string(), z.number()]).optional()) }) });
const Pick = defineFunction({ name: "Pick", description: "Picks.", params: z.object({ in: z.string(), limit: z.number().optional(), key: z.string() }),
  returns: z.union([z.string(), z.number()]).nullable(), fn: () => null });
const Stats = defineFunction({ name: "Stats", description: "Stats.", params: z.object({ values: z.array(z.number()) }),
  returns: z.record(z.string(), z.number()), fn: () => ({}) });
const Where = defineFunction({ name: "Where", description: "Where.", params: z.object({ id: z.string() }),
  returns: z.object({ x: z.number(), y: z.number().optional() }), fn: () => ({ x: 1 }) });
const Half = defineFunction({ name: "Half", description: "Halves.", params: z.object({ x: z.number() }),
  returns: z.number().nullable(), fn: () => null });
const lib = createLibrary({ root: "Box", components: [Box, Text, Icon, Input], functions: [Pick, Stats, Where, Half] });
const tools = [{ name: "find_places", description: "Find places.", inputSchema: { type: "object",
  properties: { query: { type: "string", description: "What to look for." }, limit: { type: "number", description: "At most this many." } }, required: ["query"] },
  outputSchema: { type: "array", items: { type: "string" } } }];
const spec = { ...lib.toSpec(), tools };
writeFileSync(new URL("./expected-spec.json", import.meta.url), JSON.stringify(spec, null, 2) + "\n");
writeFileSync(new URL("./expected-prompt.txt", import.meta.url), generateSystemPrompt({ library: spec, promptOptions: { tools } }));
for (const c of Object.values(spec.components)) console.log(c.signature);
for (const c of Object.values(spec.functions ?? {})) console.log(c.signature);
