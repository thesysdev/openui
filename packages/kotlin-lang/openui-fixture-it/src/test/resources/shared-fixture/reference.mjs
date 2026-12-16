// Shared cross-platform fixture: the react-lang reference. Both SDKs must export a spec whose components,
// componentGroups, root and tools equal expected-spec.json, and whose prompt equals expected-prompt.txt.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
// `node reference.mjs [dir]`: a folder whose package.json resolves @openuidev/react-lang; by default
// this repository's packages/react-lang (after pnpm install and its build), or OPENUI_REACT_LANG.
const reactLang = process.argv[2] ?? process.env.OPENUI_REACT_LANG ?? new URL("../../../../../../react-lang", import.meta.url).pathname;
const require = createRequire(reactLang + "/package.json");
const { defineComponent, defineAction, defineFunction, createLibrary, reactive, action, generateSystemPrompt } = require("@openuidev/react-lang");
const { z } = require("zod");
const nil = () => null;
const rules = z.object({ required: z.boolean().optional(), email: z.boolean().optional(), url: z.boolean().optional(),
  numeric: z.boolean().optional(), min: z.number().optional(), max: z.number().optional(),
  minLength: z.number().optional(), maxLength: z.number().optional(), pattern: z.string().optional() });

const FlightCard = defineComponent({ name: "FlightCard", description: "A flight between two airports.", component: nil,
  props: z.object({ from: z.string(), to: z.string(), price: z.number().optional(),
    cabin: z.enum(["economy", "business", "premium-economy"]).default("economy"), onBook: action().optional() }) });
const Series = defineComponent({ name: "Series", description: "One data series.", component: nil,
  props: z.object({ name: z.string(), values: z.array(z.number()) }) });
const LineChart = defineComponent({ name: "LineChart", description: "Lines over categories.", component: nil,
  props: z.object({ labels: z.array(z.string()), series: z.array(Series.ref) }) });
const TabItem = defineComponent({ name: "TabItem", description: "One tab.", component: nil,
  props: z.object({ label: z.string(), content: z.array(z.union([FlightCard.ref, LineChart.ref])) }) });
const Tabs = defineComponent({ name: "Tabs", description: "Tabs over content.", component: nil,
  props: z.object({ items: z.array(TabItem.ref) }) });
const ImageRef = z.object({ src: z.string(), alt: z.string().optional() });
const Row = defineComponent({ name: "Row", description: "A row with a leading item.", component: nil,
  props: z.object({ leading: z.union([z.string(), ImageRef, FlightCard.ref]), title: z.string() }) });
const SeatPicker = defineComponent({ name: "SeatPicker", description: "Pick a seat.", component: nil,
  props: z.object({ name: z.string(), seats: z.array(z.string()), rules: rules.optional(), value: reactive(z.string().optional()) }) });
const PassengerCount = defineComponent({ name: "PassengerCount", description: "Count passengers.", component: nil,
  props: z.object({ count: reactive(z.number()) }) });
const Screen = defineComponent({ name: "Screen", description: "A screen.", component: nil,
  props: z.object({ title: z.string(), children: z.array(z.union([Tabs.ref, Row.ref, SeatPicker.ref, PassengerCount.ref, FlightCard.ref])) }) });
const CopyToClipboard = defineAction({ name: "CopyToClipboard", description: "Copy a text.", params: z.object({ text: z.string() }) });
const FormatPrice = defineFunction({ name: "FormatPrice", description: "Join amount and currency.",
  params: z.object({ amount: z.number(), currency: z.string() }), returns: z.string(), fn: ({ amount, currency }) => `${currency} ${amount}` });

const lib = createLibrary({ root: "Screen",
  components: [Screen, FlightCard, Series, LineChart, TabItem, Tabs, Row, SeatPicker, PassengerCount],
  componentGroups: [
    { name: "Travel", components: ["Screen", "FlightCard", "Row", "Tabs", "TabItem"], notes: ["- Show flights as FlightCard."] },
    { name: "Charts", components: ["LineChart", "Series"] },
    { name: "Forms", components: ["SeatPicker", "PassengerCount"], notes: ["- Wrap fields in a form."] },
  ],
  actions: [CopyToClipboard], functions: [FormatPrice] });
const tools = [{ name: "search_flights", description: "Search flights between two airports.",
  inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, date: { type: "string" } }, required: ["from", "to"] },
  outputSchema: { type: "array", items: { type: "object", properties: { code: { type: "string" }, price: { type: "number" } }, required: ["code", "price"] } } }];
const spec = { ...lib.toSpec(), tools };
writeFileSync(new URL("./expected-spec.json", import.meta.url), JSON.stringify(spec, null, 2) + "\n");
writeFileSync(new URL("./expected-prompt.txt", import.meta.url), generateSystemPrompt({ library: spec, promptOptions: { tools } }));
for (const c of Object.values(spec.components)) console.log(c.signature);
