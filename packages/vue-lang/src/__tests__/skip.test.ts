// react-lang Renderer.tsx RenderNode memo(…, rendersSame): an element a chunk leaves unchanged is not rendered again.
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, expect, it } from "vitest";
import { h, isProxy } from "vue";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
import { Renderer } from "../Renderer.js";
import { defineRenderer, render, Stack, textRenders } from "./fixtures.js";

beforeEach(() => textRenders.clear());

it("does not re-render an unchanged element while a sibling streams", async () => {
  const program = 'root = Stack([a, b])\na = Text("one")\nb = Text("two three four")';
  const view = render(program.slice(0, 40), { isStreaming: true });
  for (let i = 41; i <= program.length; i++) {
    await view.wrapper.setProps({ response: program.slice(0, i) });
  }
  await view.wrapper.setProps({ isStreaming: false });
  await flushPromises();
  expect(view.texts()).toEqual(["one", "two three four"]);
  // `partial` flips on every pass and at the end; "one" still rendered once
  expect(textRenders.get("one")).toBe(1);
});

it("passes the evaluated props object itself, not a proxy", () => {
  const seen: unknown[] = [];
  const Probe = defineRenderer<{ n: number }>((p) => () => (seen.push(p.props), h("i")));
  const Leaf = defineComponent({
    name: "Leaf",
    props: z.object({ n: z.number() }),
    description: "leaf",
    component: Probe,
  });
  const library = createLibrary({ root: "Stack", components: [Stack, Leaf] });
  let root: { props: { children: { props: unknown }[] } } | null = null;
  mount(Renderer, {
    props: {
      library,
      response: "root = Stack([Leaf(1)])",
      onParseResult: (r) => (root = r?.root as never),
    },
  });
  expect(seen).toHaveLength(1);
  expect(isProxy(seen[0])).toBe(false);
  // A static element is not copied by evaluation, so it is the parsed props object
  expect(seen[0]).toBe(root!.props.children[0]!.props);
});

it("renders a list's elements without anchor nodes around each one", () => {
  const { wrapper } = render('root = Stack([Text("a"), Text("b"), Text("c")])');
  const stack = wrapper.find(".stack").element;
  // A Fragment per element added two empty text nodes for each
  expect(stack.childNodes.length).toBeLessThanOrEqual(5);
});
