// A component renderer written as an SFC with defineProps<ComponentRenderProps<...>>().
import { reactive } from "@openuidev/lang-core/runtime";
import { flushPromises } from "@vue/test-utils";
import { expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
import BoundInput from "./BoundInput.vue";
import CustomInput from "./CustomInput.vue";
import { render, Stack, Text } from "./fixtures.js";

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
