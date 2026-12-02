// A component renderer written as an SFC with defineProps<ComponentRenderProps<...>>().
import { reactive } from "@openuidev/lang-core/runtime";
import { flushPromises } from "@vue/test-utils";
import { expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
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
