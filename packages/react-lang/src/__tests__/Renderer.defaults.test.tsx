// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { useSetDefaultValue } from "../context";
import { createLibrary, defineComponent } from "../library";
import { Renderer } from "../Renderer";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const Field = defineComponent({
  name: "Field",
  props: z.object({ name: z.string() }),
  description: "Field",
  component: ({ props }) => {
    useSetDefaultValue({
      formName: "f",
      componentType: "Field",
      name: props.name,
      existingValue: undefined,
      defaultValue: "x",
      shouldTriggerSaveCallback: true,
    });
    return null;
  },
});
const library = createLibrary({ root: "Field", components: [Field] });

it("a default set on mount with shouldTriggerSaveCallback reaches onStateUpdate once", () => {
  const onStateUpdate = vi.fn();
  const el = document.createElement("div");
  act(() =>
    createRoot(el).render(
      createElement(Renderer, { response: 'root = Field("a")', library, onStateUpdate }),
    ),
  );
  expect(onStateUpdate).toHaveBeenCalledTimes(1);
  expect(onStateUpdate).toHaveBeenLastCalledWith({
    f: { a: { value: "x", componentType: "Field" } },
  });
});
