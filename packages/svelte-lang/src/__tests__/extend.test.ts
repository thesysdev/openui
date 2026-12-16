// library.extend() with Svelte renderers: add, override and slot components, base untouched.
import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../lib/index.js";
import Renderer from "../lib/Renderer.svelte";
import Badge from "./fixtures/Badge.svelte";
import Box from "./fixtures/Box.svelte";
import Heading from "./fixtures/Heading.svelte";
import TextView from "./fixtures/Text.svelte";

afterEach(() => cleanup());

const textProps = z.object({ text: z.string() });
const Text = defineComponent({
  name: "Text",
  props: textProps,
  description: "Text",
  component: TextView,
});
const BigText = defineComponent({
  name: "Text",
  props: textProps,
  description: "Text",
  component: Heading,
});
const Panel = defineComponent({
  name: "Panel",
  props: z.object({ children: z.array(z.union([Text.ref])) }),
  description: "Panel",
  component: Box,
});
const BadgeDef = defineComponent({
  name: "Badge",
  props: z.object({ label: z.string() }),
  description: "Badge",
  component: Badge,
});
const base = createLibrary({ root: "Panel", components: [Panel, Text] });

function html(library: typeof base, response: string) {
  const view = render(Renderer, { props: { library, response, isStreaming: false } });
  flushSync();
  const out = view.container.innerHTML;
  cleanup();
  return out;
}

it("adds a component and renders a program using it", () => {
  const lib = base.extend({ components: { add: [BadgeDef] } });
  expect(Object.keys(lib.components)).toEqual(["Panel", "Text", "Badge"]);
  expect(html(lib, 'root = Badge("new")')).toContain("<mark>new</mark>");
});

it("overrides a component: the new renderer is used everywhere, inside other components too", () => {
  const lib = base.extend({ components: { override: [BigText] } });
  const out = html(lib, 'root = Panel([Text("a"), Text("b")])');
  expect(out).toContain('<h2 class="text">a</h2>');
  expect(out).toContain('<h2 class="text">b</h2>');
  expect(out).not.toContain("<p");
});

it('adds a component into a parent\'s slot ("Parent.prop"), in the prompt and when rendered', () => {
  const lib = base.extend({
    components: { add: [{ component: BadgeDef, slots: ["Panel.children"] }] },
  });
  expect(lib.prompt()).toMatch(/\nPanel\(children: \(Text \| Badge\)\[\]\)/);
  const out = html(lib, 'root = Panel([Text("a"), Badge("b")])');
  expect(out).toContain('<p class="text">a</p>');
  expect(out).toContain("<mark>b</mark>");
});

it("leaves the base library untouched", () => {
  const prompt = base.prompt();
  const schema = JSON.stringify(base.toJSONSchema());
  base.extend({ components: { add: [{ component: BadgeDef, slots: ["Panel.children"] }] } });
  base.extend({ components: { override: [BigText] } });
  expect(Object.keys(base.components)).toEqual(["Panel", "Text"]);
  expect(base.components["Text"]).toBe(Text);
  expect(base.prompt()).toBe(prompt);
  expect(JSON.stringify(base.toJSONSchema())).toBe(schema);
  expect(html(base, 'root = Panel([Text("a")])')).toContain('<p class="text">a</p>');
});
