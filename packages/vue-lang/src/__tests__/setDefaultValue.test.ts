// context.ts useSetDefaultValue: getters, applied once streaming ends, through view.applyDefault.
import { flushPromises } from "@vue/test-utils";
import { expect, it } from "vitest";
import { h } from "vue";
import { z } from "zod/v4";
import { useGetFieldValue, useSetDefaultValue, useSetFieldValue } from "../context.js";
import { createLibrary, defineComponent } from "../library.js";
import { defineRenderer, Field, render, Stack } from "./fixtures.js";

// Shows its field, with a button that empties it
const Choice = defineComponent({
  name: "Choice",
  props: z.object({ name: z.string(), initial: z.string() }),
  description: "a field with a default",
  component: defineRenderer<{ name: string; initial: string }>((p) => {
    const getFieldValue = useGetFieldValue();
    const setFieldValue = useSetFieldValue();
    useSetDefaultValue({
      name: () => p.props.name,
      defaultValue: () => p.props.initial,
      componentType: "Choice",
    });
    return () => [
      h("output", String(getFieldValue(undefined, p.props.name) ?? "")),
      h(
        "button",
        { onClick: () => setFieldValue(undefined, "Choice", p.props.name, undefined) },
        "Empty",
      ),
    ];
  }),
});
const library = createLibrary({ root: "Stack", components: [Stack, Field, Choice] });

it("applies the latest default once streaming ends, and not again on other store writes", async () => {
  const program = 'root = Stack([Choice("size", "large"), Field("other")])';
  const view = render(program.replace("large", "lar"), { library, isStreaming: true });
  const shown = () => view.wrapper.find("output").text();
  await view.wrapper.setProps({ response: program });
  expect(shown()).toBe("");
  await view.wrapper.setProps({ isStreaming: false });
  expect(shown()).toBe("large");

  // Other store writes do not apply it again
  await view.type("other", "x");
  expect(shown()).toBe("large");
  // An emptied field gets its default again: the field's value is an input of the effect, as in
  // react-lang's useSetDefaultValue (deps include existingValue). 0.4 skipped this; 1.3 matches React.
  await view.click("Empty");
  expect(shown()).toBe("large");
});

it("shows a default written when a finished message mounts", async () => {
  const view = render('root = Stack([Choice("size", "large")])', { library });
  await flushPromises();
  expect(view.wrapper.find("output").text()).toBe("large");
});

it("stores the default when streaming ends before onError and onParseResult, as react-lang's child effects run first", async () => {
  const log: string[] = [];
  const program = 'root = Stack([Choice("size", "large")])';
  const view = render(program, {
    library,
    isStreaming: true,
    onStateUpdate: () => log.push("onStateUpdate"),
    onError: () => log.push("onError"),
    onParseResult: () => log.push("onParseResult"),
  });
  await flushPromises();
  log.length = 0;
  await view.wrapper.setProps({ isStreaming: false });
  await flushPromises();
  expect(log).toEqual(["onStateUpdate", "onError", "onParseResult"]);
});
