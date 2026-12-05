// react-lang hooks/useStateField.ts over lang-core resolveStateField.
import type { StateField } from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import { defineComponent as defineVueComponent, h } from "vue";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
import { useStateField } from "../useStateField.js";
import { defineRenderer, render, Stack } from "./fixtures.js";

it("writes a bound $variable and re-renders its readers", async () => {
  const view = render('$q = ""\nroot = Stack([Field("q", $q), Text("Query: " + $q)])');
  await view.type("q", "abc");
  expect(view.texts()).toEqual(["Query: abc"]);
  expect(view.states.at(-1)).toEqual({ $q: "abc" });
});

it("writes an unbound field as { value, componentType: undefined }", async () => {
  const view = render('root = Stack([Field("email")])');
  await view.type("email", "a@b.c");
  expect(view.states.at(-1)).toEqual({ email: { value: "a@b.c", componentType: undefined } });
  expect((view.wrapper.find("input").element as HTMLInputElement).value).toBe("a@b.c");
});

it("outside a Renderer, useOpenUI throws its own error without a Vue injection warning", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const Outside = defineVueComponent({
    setup() {
      useStateField("q");
      return () => h("div");
    },
  });
  expect(() => mount(Outside)).toThrow("useOpenUI must be used within a <Renderer /> component.");
  expect(warn.mock.calls.flat().join(" ")).not.toContain("injection");
  warn.mockRestore();
});

it("warns in development when the value is passed as a plain value, also one not yet streamed", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const PlainField = defineComponent({
    name: "PlainField",
    props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
    description: "useStateField with plain values",
    component: defineRenderer<{ name: string; value: StateField<string | undefined> }>((p) => {
      // As JavaScript can call it (the types reject it): a plain value is read once and does
      // not follow the streamed binding
      const field = useStateField(p.props.name, p.props.value as never);
      return () => h("input", { name: field.name, value: field.value ?? "" });
    }),
  });
  const view = render('root = Stack([PlainField("q"', {
    library: createLibrary({ root: "Stack", components: [Stack, PlainField] }),
    isStreaming: true,
  });
  await flushPromises();
  await view.wrapper.setProps({ response: 'root = Stack([PlainField("q", $q)])\n$q = "x"' });
  await view.wrapper.setProps({ isStreaming: false });
  await flushPromises();
  const warnings = warn.mock.calls.flat().filter((m) => String(m).includes("useStateField"));
  expect(warnings).toHaveLength(1);
  // useStateField(name) alone is a form field: no warning
  warn.mockClear();
  render('root = Stack([Field("email")])');
  expect(warn.mock.calls.flat().join(" ")).not.toContain("useStateField");
  warn.mockRestore();
});
