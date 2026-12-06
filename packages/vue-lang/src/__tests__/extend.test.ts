// library.extend() with Vue renderers: add, override and slot components, base untouched.
import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { h } from "vue";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
import { Renderer } from "../Renderer.js";
import { defineRenderer } from "./fixtures.js";

const text = (tag: string) =>
  defineComponent({
    name: "Text",
    props: z.object({ text: z.string() }),
    description: "Text",
    component: defineRenderer<{ text: string }>(
      (p) => () => h(tag, { class: "text" }, p.props.text),
    ),
  });
const Text = text("p");
const Panel = defineComponent({
  name: "Panel",
  props: z.object({ children: z.array(z.union([Text.ref])) }),
  description: "Panel",
  component: defineRenderer<{ children: any[] }>(
    (p) => () => h("section", [p.renderNode(p.props.children)]),
  ),
});
const Badge = defineComponent({
  name: "Badge",
  props: z.object({ label: z.string() }),
  description: "Badge",
  component: defineRenderer<{ label: string }>((p) => () => h("mark", p.props.label)),
});
const base = createLibrary({ root: "Panel", components: [Panel, Text] });

const html = (library: typeof base, response: string) =>
  mount(Renderer, { props: { library, response, isStreaming: false } }).html();

it("adds a component and renders a program using it", () => {
  const lib = base.extend({ components: { add: [Badge] } });
  expect(Object.keys(lib.components)).toEqual(["Panel", "Text", "Badge"]);
  expect(html(lib, 'root = Badge("new")')).toContain("<mark>new</mark>");
});

it("overrides a component: the new renderer is used everywhere, inside other components too", () => {
  const lib = base.extend({ components: { override: [text("h2")] } });
  const out = html(lib, 'root = Panel([Text("a"), Text("b")])');
  expect(out).toContain('<h2 class="text">a</h2>');
  expect(out).toContain('<h2 class="text">b</h2>');
  expect(out).not.toContain("<p");
});

it('adds a component into a parent\'s slot ("Parent.prop"), in the prompt and when rendered', () => {
  const lib = base.extend({
    components: { add: [{ component: Badge, slots: ["Panel.children"] }] },
  });
  expect(lib.prompt()).toMatch(/\nPanel\(children: \(Text \| Badge\)\[\]\)/);
  const out = html(lib, 'root = Panel([Text("a"), Badge("b")])');
  expect(out).toContain('<p class="text">a</p>');
  expect(out).toContain("<mark>b</mark>");
});

it("leaves the base library untouched", () => {
  const prompt = base.prompt();
  const schema = JSON.stringify(base.toJSONSchema());
  base.extend({ components: { add: [{ component: Badge, slots: ["Panel.children"] }] } });
  base.extend({ components: { override: [text("h2")] } });
  expect(Object.keys(base.components)).toEqual(["Panel", "Text"]);
  expect(base.components["Text"]).toBe(Text);
  expect(base.prompt()).toBe(prompt);
  expect(JSON.stringify(base.toJSONSchema())).toBe(schema);
  expect(html(base, 'root = Panel([Text("a")])')).toContain('<p class="text">a</p>');
});
