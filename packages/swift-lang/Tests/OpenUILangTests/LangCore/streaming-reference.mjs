// lang-core 1.2.0's streaming parser over the programs below, for StreamingParityTests.swift, which
// runs it at test time:
//   node streaming-reference.mjs [lang-core dir]          -> JSON on stdout (see the end of this file)
//   node streaming-reference.mjs [lang-core dir] --frame <program> <prefix length>
//                                                         -> that prefix's projection (to report a difference)
// The lang-core dir (or OPENUI_LANG_CORE) is a folder whose package.json resolves @openuidev/lang-core and
// zod; by default this repository's packages/lang-core, after pnpm install and its build.
//
// Each program streams one UTF-16 code unit at a time. Every prefix's result is projected (`project`),
// written as JSON with sorted keys, and hashed; the finished stream's projection is written in full.
// The projection leaves out what the Swift port knowingly shapes differently (the same as the Kotlin
// port's StreamingParityTest): an error's `source` (some lang-core parser errors have none) and `hint`
// (the Swift library enriches every parse, as react-lang's createLibrary does; the bare lang-core parser
// does not), an empty `path`, a state default that is `undefined` (null), and repeats in meta.unresolved
// (each name is listed once).
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const frameAt = args.indexOf("--frame");
const frameRequest = frameAt >= 0 ? { name: args[frameAt + 1], length: Number(args[frameAt + 2]) } : null;
const positional = frameAt >= 0 ? args.slice(0, frameAt) : args;
const langCore = positional[0] ?? process.env.OPENUI_LANG_CORE ?? new URL("../../../../lang-core", import.meta.url).pathname;
const require = createRequire(join(langCore, "package.json"));
const { createStreamingParser, createLibrary, defineComponent, action, markReactive } = require("@openuidev/lang-core");
const { z } = require("zod");
const version = JSON.parse(readFileSync(join(dirname(require.resolve("@openuidev/lang-core")), "../package.json"), "utf8")).version;
if (!/^1\.[23]\./.test(version)) throw new Error(`lang-core 1.2 or 1.3 expected, found ${version}`);

// ---- the library ----

const reactive = (s) => (markReactive(s), s);
const component = (name, description, props) => defineComponent({ name, description, component: null, props: z.object(props) });
const TextContent = component("TextContent", "Text.", { text: z.string(), size: z.enum(["small", "default", "large", "large-heavy"]).optional() });
const Tag = component("Tag", "A tag.", { text: z.string(), variant: z.enum(["neutral", "success", "warning"]).optional() });
const Button = component("Button", "A button.", { label: z.string(), action: action().optional(), variant: z.enum(["primary", "secondary", "tertiary"]).optional() });
const Buttons = component("Buttons", "A row of buttons.", { buttons: z.array(Button.ref), direction: z.enum(["row", "column"]).optional() });
const Col = component("Col", "A table column.", { label: z.string(), data: z.any(), type: z.enum(["string", "number"]).optional() });
const Table = component("Table", "A table.", { columns: z.array(Col.ref) });
const Input = component("Input", "A text field.", { name: z.string(), placeholder: z.string().optional(), value: reactive(z.string().optional()),
  rules: z.object({ required: z.boolean().optional(), minLength: z.number().optional() }).optional() });
const Form = component("Form", "A form.", { name: z.string(), fields: z.array(Input.ref), buttons: Buttons.ref });
const Series = component("Series", "A data series.", { name: z.string(), values: z.array(z.number()) });
const LineChart = component("LineChart", "Lines over categories.", { labels: z.array(z.string()), series: z.array(Series.ref) });
const Card = component("Card", "A card.", { children: z.array(z.union([TextContent.ref, Tag.ref, Buttons.ref, Table.ref, Form.ref, LineChart.ref])) });
const Stack = component("Stack", "A flex container.", { children: z.array(z.any()), direction: z.enum(["row", "column"]).optional(), gap: z.number().optional() });
const library = createLibrary({ root: "Stack", components: [Stack, Card, TextContent, Tag, Button, Buttons, Col, Table, Input, Form, Series, LineChart] });
const spec = library.toSpec();

// ---- the programs ----

const programs = [
  ["basic", `root = Stack([title, body])
title = TextContent("Hello", "large-heavy")
body = TextContent("A first program.")
`],
  ["cards", `root = Stack([kpis, tickets], "row", 8)
kpis = Card([TextContent("Open", "small"), TextContent("12", "large"), Tag("Live", "success")])
tickets = Card([Table([Col("Ticket", ["T-1", "T-2"]), Col("Count", [3, 4.5], "number")]), Buttons([Button("Refresh", @ToAssistant("Refresh"))])])
`],
  ["state-actions", `$count = 0
$mode = "list"
root = Stack([status, controls])
status = TextContent("Count: " + $count + " | Mode: " + $mode)
controls = Buttons([inc, toGrid, reset, send], "row")
inc = Button("Add one", @Set($count, $count + 1), "secondary")
toGrid = Button("Grid", @Set($mode, "grid"))
reset = Button("Reset", @Reset($count), "tertiary")
send = Button("Send", Action([@Set($count, $count + 10), @ToAssistant("Report", {source: "counter"}), @OpenUrl("https://openui.com")]), "primary")
`],
  ["search-binding", `$query = ""
root = Stack([search, echo, results])
search = Input("search", "Search tickets", $query)
echo = TextContent("You typed: " + $query, "small")
items = [{title: "Login fails", owner: "Ada"}, {title: "Slow search", owner: "Linus"}]
matches = @Filter(items, "title", "contains", $query)
results = Table([Col("Title", matches.title), Col("Owner", matches.owner), Col("Rows", @Count(matches), "number")])
`],
  ["query-mutation", `$city = "Paris"
root = Stack([TextContent("Weather in " + $city), temp, save])
weather = Query("get_weather", {city: $city}, {temp: 0}, 30)
temp = TextContent("Temp: " + weather.temp)
saved = Mutation("save_city", {city: $city})
save = Buttons([Button("Save", Action([@Run(saved), @Run(weather)]))])
`],
  ["fenced-response", "Sure! Here it is, in a ```openui``` block:\n\n```openui\nroot = Stack([header, body])\nheader = TextContent(\"Weekly summary\", \"large\")\nbody = TextContent(\"Revenue grew **12%** week over week.\")\n```\n\nWant a chart too?\n"],
  ["computed", `$price = 12.5
$qty = 3
$total = $price * $qty
$big = $total > 30 ? "big" : "small"
root = Stack([line, rounded, TextContent($big, $qty >= 3 && !false ? "large" : "small")])
line = TextContent("Total: $" + $total + " / " + ($qty - 1) % 2)
rounded = Table([Col("Rounded", @Round([1.24, 2.56, -0.5e1], 1), "number")])
`],
  ["strings", `root = Stack([a, b, c, d])
a = TextContent("Quotes \\"inside\\" and a \\\\ backslash\\nnew line\\ttab")
b = TextContent("Caf\\u00e9 and café, emoji \u{1F680}\u{1F44B}\u{1F3FD} and CJK 漢字")
c = TextContent('single \\'quoted\\' text')
d = TextContent("unicode escape pair \\ud83d\\ude80 end")
`],
  ["errors", `root = Stack([known, unknown, missing, extra, wrong, form])
known = TextContent("ok")
unknown = Widget("nope")
missing = TextContent()
extra = Tag("a", "neutral", "surplus", 4)
wrong = Card([Input("x")])
form = Form("f", [Input("email", "Email", null, {required: true})], Buttons([Button("Go")]))
orphan = TextContent("not reachable")
`],
  ["each-members", `$rows = [{name: "Ada", team: "Core"}, {name: "Linus", team: "Kernel"}]
$pick = {label: "Small", size: "S"}
root = Stack([people, tags, picks])
people = Table([Col("Name", $rows.name), Col("Team", @Each($rows, "r", Tag(r.team, "neutral")))])
tags = Stack(@Each($rows, "r", Button(r.name + " desk", @ToAssistant("Ping " + r.name))))
picks = Buttons([Button($pick.label), Button($rows[0].name), Button(missingRef)])
`],
  ["chart-form", `$email = ""
root = Stack([chart, signup])
chart = Card([LineChart(["Mon", "Tue", "Wed"], [Series("Visits", [3, 7, 5]), Series("Sales", [1, 2, 3])])])
signup = Form("signup", [Input("email", "you@example.com", $email, {required: true, minLength: 3})], Buttons([Button("Join", @ToAssistant("Join", {email: $email}), "primary")]))
`],
  ["comments-and-forward-refs", `# a comment line
root = Stack([later, TextContent("inline")]) // trailing comment
later = Card([TextContent(label)])
label = "defined after use"
`],
  ["root-expression", `$dark = false
root = $dark ? Stack([TextContent("dark")]) : Stack([TextContent("light")])
`],
  ["prose-with-paren", "Here is the layout (one card\nroot = Stack([card])\ncard = Card([TextContent(\"Hi\")])\n"],
  ["prose-unclosed-quote", "You're set\nroot = Stack([TextContent(\"A\")])\n"],
  ["mismatched-closer-last", "root = Stack([a, b])\na = TextContent(\"x\")\nb = Tag(\"y\"]\n"],
  ["extra-closer", "root = Stack([a]))\na = TextContent(\"x\")\n"],
  // Known differences (StreamingParityTests.knownDifferences): lang-core's streamed result differs from
  // its own one-shot parse here, and the Swift stream returns the one-shot result.
  ["mismatched-closer-then-statement", "$s = {k: 1)\nroot = Stack([a)\na = TextContent(\"x\")\n"],
  ["redefined", "root = Stack([a])\na = TextContent(\"x\")\na = TextContent(\"y\")\n"],
  ["no-trailing-newline", `root = Stack([a, b])
a = TextContent("x")
b = TextContent("y")`],
];

// ---- the projection ----

/** JSON with sorted keys; elements always carry hasDynamicProps (undefined means true). */
function canon(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : canon(x))).join(",") + "]";
  const o = v.type === "element" ? { ...v, hasDynamicProps: v.hasDynamicProps !== false } : v;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined && typeof o[k] !== "function").sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}";
}

function project(r) {
  const root = r.root
    ? { kind: "element", typeName: r.root.typeName, statementId: r.root.statementId, partial: r.root.partial,
        static: r.root.hasDynamicProps === false, json: r.root.hasDynamicProps === false ? JSON.parse(JSON.stringify(r.root)) : undefined }
    : r.rootExpression ? { kind: "expression" } : null;
  const m = r.meta;
  return canon({
    root,
    meta: { incomplete: m.incomplete, unresolved: [...new Set(m.unresolved)], orphaned: m.orphaned, statementCount: m.statementCount,
      errors: m.errors.map((e) => ({ code: e.code, message: e.message, statementId: e.statementId,
        component: e.component, path: e.path || undefined, severity: e.severity })) },
    state: Object.fromEntries(Object.entries(r.stateDeclarations ?? {}).map(([k, v]) => [k, v === undefined ? null : JSON.parse(JSON.stringify(v))])),
    queries: r.queryStatements.map((q) => q.statementId),
    mutations: r.mutationStatements.map((q) => q.statementId),
  });
}

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex").slice(0, 16);

if (frameRequest) {
  const source = programs.find(([name]) => name === frameRequest.name)?.[1];
  if (source === undefined) throw new Error(`no program ${frameRequest.name}`);
  const p = createStreamingParser(spec.schema, spec.root);
  let r = p.getResult();
  for (let i = 0; i < frameRequest.length; i++) r = p.push(source[i]);
  process.stdout.write(project(r));
} else {
  const out = programs.map(([name, source]) => {
    const p = createStreamingParser(spec.schema, spec.root);
    const hashes = [];
    for (let i = 0; i < source.length; i++) hashes.push(sha(project(p.push(source[i]))));
    return { name, source, hashes, finish: project(p.getResult(true)) };
  });
  process.stdout.write(JSON.stringify({ langCore: version, spec, programs: out }));
}
