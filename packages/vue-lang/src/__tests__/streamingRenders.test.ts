import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { h, nextTick } from "vue";
import { z } from "zod/v4";
import { useGetFieldValue } from "../context.js";
import { createLibrary, defineComponent } from "../library.js";
import { Renderer } from "../Renderer.js";
import { useStateField } from "../useStateField.js";
import { defineRenderer } from "./fixtures.js";

// react-lang's context keeps its identity while text streams in, so an element a chunk leaves
// unchanged does not re-render even when it reads state. The Vue context must not track the
// per-chunk view either.

const renders = { field: 0, getter: 0 };
let setField: (value: unknown) => void = () => {};

const Field = defineComponent({
  name: "Field",
  props: z.object({ name: z.string() }),
  description: "",
  component: defineRenderer<{ name: string }>((p) => {
    const field = useStateField(() => p.props.name);
    setField = field.setValue;
    return () => {
      renders.field++;
      return h("i", String(field.value ?? ""));
    };
  }),
});

const Getter = defineComponent({
  name: "Getter",
  props: z.object({ name: z.string() }),
  description: "",
  component: defineRenderer<{ name: string }>((p) => {
    const getFieldValue = useGetFieldValue();
    return () => {
      renders.getter++;
      return h("u", String(getFieldValue(undefined, p.props.name) ?? ""));
    };
  }),
});

const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.string() }),
  description: "",
  component: defineRenderer<{ text: string }>((p) => () => h("b", p.props.text)),
});

const Stack = defineComponent({
  name: "Stack",
  props: z.object({ children: z.array(z.any()) }),
  description: "",
  component: defineRenderer<{ children: unknown[] }>(
    (p) => () => h("div", [p.renderNode(p.props.children)]),
  ),
});

const library = createLibrary({ components: [Stack, Field, Getter, Text], root: "Stack" });

it("does not re-render state readers on chunks that leave them unchanged", async () => {
  const full =
    'root = Stack([a, b, c])\na = Field("x")\nb = Getter("x")\nc = Text("streaming text")\n';
  const start = full.indexOf("c = ") + 'c = Text("s'.length;
  const wrapper = mount(Renderer, {
    props: { response: full.slice(0, start), library, isStreaming: true },
  });
  await nextTick();
  const before = { ...renders };

  for (let end = start + 1; end < full.length - 2; end++) {
    await wrapper.setProps({ response: full.slice(0, end) });
  }
  expect(wrapper.find("b").text()).toContain("streaming tex");
  expect(renders).toEqual(before);

  // A store change still reaches both
  await wrapper.setProps({ response: full, isStreaming: false });
  await nextTick();
  const settled = { ...renders };
  setField("typed");
  await nextTick();
  expect(wrapper.find("i").text()).toBe("typed");
  expect(wrapper.find("u").text()).toBe("typed");
  expect(renders.field).toBeGreaterThan(settled.field);
  expect(renders.getter).toBeGreaterThan(settled.getter);
});
