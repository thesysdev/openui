// A component renderer written as an SFC with defineProps<ComponentRenderProps<...>>().
import { reactive } from "@openuidev/lang-core/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { h } from "vue";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
import { RenderNode } from "../RenderNode.js";
import BoundInput from "./BoundInput.vue";
import CustomInput from "./CustomInput.vue";
import EventsHost from "./EventsHost.vue";
import { defineRenderer, render, Stack, Text } from "./fixtures.js";
import GreetingView from "./Greeting.vue";
import PanelView from "./Panel.vue";
import { GreetingSchema, PanelSchema } from "./schemas.js";

const Custom = defineComponent({
  name: "Custom",
  props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
  description: "A custom input",
  component: CustomInput,
});
const library = createLibrary({ root: "Stack", components: [Stack, Text, Custom] });

it("binds an SFC component to a $variable", async () => {
  const view = render('$q = "hi"\nroot = Stack([Custom("q", $q), Text("q=" + $q)])', { library });
  await flushPromises();
  expect((view.wrapper.find("input").element as HTMLInputElement).value).toBe("hi");
  await view.type("q", "there");
  expect(view.texts()).toEqual(["q=there"]);
});

const Bound = defineComponent({
  name: "Bound",
  props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
  description: "An input bound with v-model",
  component: BoundInput,
});
const boundLibrary = createLibrary({ root: "Stack", components: [Stack, Text, Bound] });

it("v-model on field.value writes the bound $variable", async () => {
  const view = render('$q = "hi"\nroot = Stack([Bound("q", $q), Text("q=" + $q)])', {
    library: boundLibrary,
  });
  await flushPromises();
  expect((view.wrapper.find("input").element as HTMLInputElement).value).toBe("hi");
  await view.type("q", "there");
  expect(view.texts()).toEqual(["q=there"]);
  expect(view.states.at(-1)).toEqual({ $q: "there" });
  expect(view.errors.flat()).toEqual([]);
});

it("v-model on field.value writes an unbound form field", async () => {
  const view = render('root = Stack([Bound("email")])', { library: boundLibrary });
  await view.type("email", "a@b.c");
  expect(view.states.at(-1)).toEqual({ email: { value: "a@b.c", componentType: undefined } });
});

it("v-model on field.value works in a program still streaming", async () => {
  const view = render('$q = "hi"\nroot = Stack([Bound("q", $q), Text("q=" + $q)', {
    library: boundLibrary,
    isStreaming: true,
  });
  await flushPromises();
  await view.type("q", "typed");
  expect(view.texts()).toEqual(["q=typed"]);
  await view.wrapper.setProps({
    response: '$q = "hi"\nroot = Stack([Bound("q", $q), Text("q=" + $q)])',
    isStreaming: false,
  });
  await flushPromises();
  expect(view.texts()).toEqual(["q=typed"]);
  expect((view.wrapper.find("input").element as HTMLInputElement).value).toBe("typed");
});

const Greeting = defineComponent({
  name: "Greeting",
  props: GreetingSchema,
  description: "A greeting",
  component: GreetingView,
});
const Panel = defineComponent({
  name: "Panel",
  props: PanelSchema,
  description: "A titled container",
  component: PanelView,
});
const schemaLibrary = createLibrary({
  root: "Stack",
  components: [Stack, Text, Bound, Greeting, Panel],
});

it("an SFC typed from its schema receives its props", async () => {
  const view = render('root = Stack([Greeting("ada", "happy")])', { library: schemaLibrary });
  await flushPromises();
  const p = view.wrapper.find(".greeting");
  expect(p.text()).toBe("Hello, ADA!");
  expect(p.attributes("data-mood")).toBe("happy");
});

it("<RenderNode> renders an element's children in a template", async () => {
  const view = render('root = Stack([Panel("T", [Text("a"), Text("b")])])', {
    library: schemaLibrary,
  });
  await flushPromises();
  expect(view.wrapper.find(".panel h3").text()).toBe("T");
  expect(view.wrapper.findAll(".panel .text").map((t) => t.text())).toEqual(["a", "b"]);
});

it("an input inside <RenderNode> keeps its element and focus while typing", async () => {
  const view = render('$q = ""\nroot = Stack([Panel("T", [Bound("q", $q), Text("q=" + $q)])])', {
    library: schemaLibrary,
  });
  await flushPromises();
  const input = view.wrapper.find("input").element as HTMLInputElement;
  input.focus();
  let typed = "";
  for (const ch of "hello") {
    typed += ch;
    input.value = typed;
    input.dispatchEvent(new Event("input"));
    await flushPromises();
    expect(view.wrapper.find("input").element).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(typed);
  }
  expect(view.texts()).toEqual(["q=hello"]);
  view.wrapper.unmount();
});

it("<RenderNode> renders strings, arrays and nothing", async () => {
  const Show = defineComponent({
    name: "Show",
    props: z.object({ value: z.any().optional() }),
    description: "Renders its value",
    component: defineRenderer<{ value?: unknown }>(
      (p) => () => h("div", { class: "show" }, [h(RenderNode, { value: p.props.value })]),
    ),
  });
  const lib = createLibrary({ root: "Stack", components: [Stack, Text, Show] });
  const view = render('root = Stack([Show("s"), Show(["x", Text("y")]), Show()])', {
    library: lib,
  });
  await flushPromises();
  expect(view.wrapper.findAll(".show").map((s) => s.text())).toEqual(["s", "xy", ""]);
});

it("@action, @error and @state-update on <Renderer> bind its callbacks", async () => {
  const wrapper = mount(EventsHost, {
    attachTo: document.body,
    props: { response: 'root = Stack([Btn("Go"), Field("q"), Nope()])' },
  });
  await flushPromises();
  await wrapper.find("button").trigger("click");
  await wrapper.find('input[name="q"]').setValue("x");
  await flushPromises();
  expect(wrapper.emitted("action")?.[0]?.[0]).toMatchObject({ humanFriendlyMessage: "Go" });
  expect(wrapper.emitted("state")?.at(-1)?.[0]).toMatchObject({ q: { value: "x" } });
  expect(wrapper.emitted("error")?.[0]?.[0]).toEqual([
    expect.objectContaining({ code: "unknown-component" }),
  ]);
  wrapper.unmount();
});
