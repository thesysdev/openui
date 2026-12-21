// What react-lang's Renderer passes to onError for the scenarios of OnErrorParityTest (and the text it
// draws), in jsdom. OnErrorParityTest runs it at test time:
//   node reference.mjs [reactLangDir] [out.json]
// reactLangDir (or OPENUI_REACT_LANG) is a folder whose package.json resolves @openuidev/react-lang, react,
// react-dom, jsdom and zod; by default this repository's packages/react-lang after pnpm install and its
// build. Without out.json it prints.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const reactLang = process.argv[2] || process.env.OPENUI_REACT_LANG || new URL("../../../../../../react-lang", import.meta.url).pathname;
const require = createRequire(join(reactLang, "package.json"));

const { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>");
for (const k of ["window", "document", "navigator", "HTMLElement", "Node", "MouseEvent", "Event"]) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { act, createElement } = require("react");
const { createRoot } = require("react-dom/client");
const { z } = require("zod/v4");
const { action, defineFunction, createLibrary, defineComponent, Renderer, useTriggerAction } = require("@openuidev/react-lang");

const Stack = defineComponent({
  name: "Stack",
  props: z.object({ children: z.array(z.any()) }),
  description: "Stack",
  component: ({ props, renderNode }) => createElement("div", null, renderNode(props.children)),
});
const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.string() }),
  description: "Text",
  component: ({ props }) => createElement("span", null, String(props.text)),
});
const Num = defineComponent({
  name: "Num",
  props: z.object({ value: z.number() }),
  description: "Num",
  component: ({ props }) => createElement("span", null, String(props.value)),
});
const Button = defineComponent({
  name: "Button",
  props: z.object({ label: z.string(), action: action().optional() }),
  description: "Button",
  component: ({ props }) => {
    const trigger = useTriggerAction();
    return createElement("button", { onClick: () => trigger(props.label, undefined, props.action) }, props.label);
  },
});
const Boom = defineFunction({
  name: "Boom",
  description: "Throws.",
  params: z.object({ x: z.number() }),
  returns: z.string(),
  fn: () => {
    throw new Error("boom");
  },
});
const library = createLibrary({ root: "Stack", components: [Stack, Text, Num, Button], functions: [Boom] });
const toolProvider = {
  ok: async () => ({ n: 1 }),
  fail: async () => {
    throw new Error("nope");
  },
};

const scenarios = {
  functionThrows: { program: 'root = Stack([Text(@Boom(1))])\n' },
  twoThrows: { program: 'root = Stack([Text(@Boom(1)), t])\nt = Text(@Boom(2))\n' },
  unknownComponent: { program: 'root = Stack([Nope("x")])\n' },
  unknownFunction: { program: 'root = Stack([Text(@Nope(1))])\n' },
  missingRequired: { program: "root = Stack([Text()])\n" },
  nullRequired: { program: "root = Stack([Text(null)])\n" },
  typeMismatch: { program: 'root = Stack([Num("abc")])\n' },
  excessArgs: { program: 'root = Stack([Text("a", "b")])\n' },
  toolError: { program: 'q = Query("fail", {}, {n: 0})\nroot = Stack([Text("x")])\n' },
  toolNotFound: { program: 'q = Query("missing", {}, {n: 0})\nroot = Stack([Text("x")])\n' },
  incomplete: { program: 'root = Stack([Text("a"' },
  garbage: { program: "hello world" },
  actionError: { program: 'm = Mutation("fail", {})\nroot = Stack([Button("Go", Action([@Run(m)]))])\n', press: true },
  actionToolNotFound: { program: 'm = Mutation("missing", {})\nroot = Stack([Button("Go", Action([@Run(m)]))])\n', press: true },
  queryCycle: { program: 'a = Query("ok", {v: b.n}, {n: 0})\nb = Query("ok", {v: a.n}, {n: 0})\nroot = Stack([Text("x")])\n' },
  nested: { program: 'root = Stack([Text("a"), ["b", Text("c")], null])\n' },
  sameTwice: { program: 'root = Stack(items)\nitems = [a, a]\na = Text("x")\n' },
  coercion: { program: "root = Stack([Text(42), Text(1.5), Text(1e21), Text(true)])\n" },
  coercionState: { program: "$a = 42\n$b = 1.5\n$c = 1e21\n$d = true\nroot = Stack([Text($a), Text($b), Text($c), Text($d)])\n" },
};

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

const out = {};
for (const [name, s] of Object.entries(scenarios)) {
  const calls = [];
  let phase = "";
  const onError = (e) => calls.push({ phase, errors: JSON.parse(JSON.stringify(e)) });
  const container = document.createElement("div");
  const root = createRoot(container);
  const draw = (response, isStreaming) =>
    act(async () => root.render(createElement(Renderer, { response, library, isStreaming, onError, toolProvider })));
  const half = s.program.slice(0, Math.floor(s.program.length / 2));
  phase = "streaming-half"; await draw(half, true); await flush();
  phase = "streaming-full"; await draw(s.program, true); await flush();
  phase = "settled"; await draw(s.program, false); await flush(); await flush();
  phase = "rerender"; await draw(s.program, false); await flush();
  if (s.press) {
    phase = "press";
    const b = container.querySelector("button");
    await act(async () => b.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await flush(); await flush();
  }
  phase = "restream"; await draw(half, true); await flush();
  out[name] = { program: s.program, press: s.press ?? false, calls, text: container.textContent };
  await act(async () => root.unmount());
}
const result = JSON.stringify(out, null, 2) + "\n";
if (process.argv[3]) writeFileSync(process.argv[3], result);
else process.stdout.write(result);
dom.window.close();
