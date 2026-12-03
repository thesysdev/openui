// The Vue view layer over lang-core's renderer runtime: boundary phases, render props, renderNode's
// result, context refs, field validation and the brand rule.
import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import {
  defineComponent as defineVueComponent,
  ErrorCodes,
  h,
  type FunctionalComponent,
} from "vue";
import { z } from "zod/v4";
import { useIsStreaming } from "../context.js";
import { createLibrary, defineComponent } from "../library.js";
import { Renderer } from "../Renderer.js";
import { RENDER_PHASES, renderDeep } from "../RenderNode.js";
import { createFormValidation } from "../validation.js";
import { Stack } from "./fixtures.js";

it("catches setup and render errors by Vue's ErrorCodes", () => {
  expect([ErrorCodes.SETUP_FUNCTION, ErrorCodes.RENDER_FUNCTION]).toEqual([0, 1]);
  expect(RENDER_PHASES).toContain("https://vuejs.org/error-reference/#runtime-0");
  expect(RENDER_PHASES).toContain("https://vuejs.org/error-reference/#runtime-1");
  expect(RENDER_PHASES).toContain("render function");
});

it("passes components only the render props they declare; function components get all three", () => {
  const seen: Record<string, unknown>[] = [];
  const PropsOnly = defineVueComponent({
    props: { props: { type: Object, required: true } },
    setup: (p) => () => h("i", { class: "only" }, String((p.props as { n: number }).n)),
  });
  const Plain: FunctionalComponent<Record<string, unknown>> = (p) => (
    seen.push(p),
    h("b", "plain")
  );
  const library = createLibrary({
    root: "Stack",
    components: [
      Stack,
      defineComponent({
        name: "A",
        props: z.object({ n: z.number() }),
        description: "a",
        component: PropsOnly as never,
      }),
      defineComponent({
        name: "B",
        props: z.object({ n: z.number() }),
        description: "b",
        component: Plain as never,
      }),
    ],
  });
  const wrapper = mount(Renderer, { props: { library, response: "root = Stack([A(1), B(2)])" } });
  const only = wrapper.find("i.only");
  expect(only.text()).toBe("1");
  expect(only.attributes()).toEqual({ class: "only" });
  expect(Object.keys(seen[0]!).sort()).toEqual(["props", "renderNode", "statementId"]);
});

it("renders nothing as null, scalars as strings and arrays as keyed fragments", () => {
  expect(renderDeep(null)).toBeNull();
  expect(renderDeep(undefined)).toBeNull();
  expect(renderDeep({ a: 1 })).toBeNull();
  expect(renderDeep(3)).toBe("3");
  const nodes = renderDeep(["x", ["y"]]) as { key: unknown }[];
  expect(nodes.map((n) => n.key)).toEqual([0, 1]);
});

it("returns the Renderer's own isStreaming ref", () => {
  const refs: unknown[] = [];
  const Probe: FunctionalComponent = () => (refs.push(useIsStreaming(), useIsStreaming()), h("i"));
  const library = createLibrary({
    root: "P",
    components: [
      defineComponent({
        name: "P",
        props: z.object({}),
        description: "p",
        component: Probe as never,
      }),
    ],
  });
  mount(Renderer, { props: { library, response: "root = P()" } });
  expect(refs[0]).toBe(refs[1]);
});

it("validates fields through lang-core's validator, with reactive errors", () => {
  const form = createFormValidation();
  const rules = [{ type: "required" }];
  expect(form.validateField("name", "", rules)).toBe(false);
  expect(form.errors["name"]).toBe("This field is required");
  form.clearFieldError("name");
  expect(form.getFieldError("name")).toBeUndefined();
  form.registerField("name", rules, () => ({ value: "Ada", componentType: "Input" }));
  expect(form.validateForm()).toBe(true);
});
