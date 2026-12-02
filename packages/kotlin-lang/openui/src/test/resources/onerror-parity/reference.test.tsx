// @vitest-environment jsdom
// What react-lang's Renderer passes to onError for the scenarios of OnErrorParityTest (and the text it
// draws). To capture it again: copy this file to packages/react-lang/src/, build react-lang's
// dependencies, then `ORACLE_OUT=<this folder>/react.json pnpm vitest run src/reference.test.tsx`.
import { action, defineFunction, type OpenUIError } from "@openuidev/lang-core";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { it } from "vitest";
import { z } from "zod/v4";
import { writeFileSync } from "node:fs";
import { useTriggerAction } from "./context";
import { createLibrary, defineComponent } from "./library";
import { Renderer } from "./Renderer";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const Stack = defineComponent({
  name: "Stack",
  props: z.object({ children: z.array(z.any()) }),
  description: "Stack",
  component: ({ props, renderNode }) => createElement("div", null, renderNode(props.children) as never),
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
    return createElement("button", { onClick: () => trigger(props.label, undefined, props.action as never) }, props.label);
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

const scenarios: Record<string, { program: string; press?: boolean }> = {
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

it("captures", async () => {
  const out: Record<string, unknown> = {};
  for (const [name, s] of Object.entries(scenarios)) {
    const calls: { phase: string; errors: OpenUIError[] }[] = [];
    let phase = "";
    const onError = (e: OpenUIError[]) => calls.push({ phase, errors: JSON.parse(JSON.stringify(e)) });
    const container = document.createElement("div");
    const root = createRoot(container);
    const draw = (response: string, isStreaming: boolean) =>
      act(async () => root.render(createElement(Renderer, { response, library, isStreaming, onError, toolProvider })));
    const half = s.program.slice(0, Math.floor(s.program.length / 2));
    phase = "streaming-half"; await draw(half, true); await flush();
    phase = "streaming-full"; await draw(s.program, true); await flush();
    phase = "settled"; await draw(s.program, false); await flush(); await flush();
    phase = "rerender"; await draw(s.program, false); await flush();
    if (s.press) {
      phase = "press";
      const b = container.querySelector("button")!;
      await act(async () => b.dispatchEvent(new MouseEvent("click", { bubbles: true })));
      await flush(); await flush();
    }
    phase = "restream"; await draw(half, true); await flush();
    out[name] = { program: s.program, press: s.press ?? false, calls, text: container.textContent };
    await act(async () => root.unmount());
  }
  writeFileSync(process.env.ORACLE_OUT ?? "/dev/stdout", JSON.stringify(out, null, 2) + "\n");
});
