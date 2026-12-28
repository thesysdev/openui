// @vitest-environment jsdom
import type { ActionEvent } from "@openuidev/lang-core";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { z } from "zod/v4";
import { useTriggerAction } from "./context";
import { createLibrary, defineComponent } from "./library";
import { Renderer } from "./Renderer";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const Button = defineComponent({
  name: "Button",
  props: z.object({ label: z.string(), action: z.any() }),
  description: "Button",
  component: function Button({ props }) {
    const trigger = useTriggerAction();
    return createElement(
      "button",
      {
        onClick: () =>
          void trigger(props.label, undefined, props.action, (stored, page) => ({
            shaped: stored,
            page: page.values,
            root: page.program?.root?.typeName,
          })),
      },
      props.label,
    );
  },
});
const library = createLibrary({ root: "Button", components: [Button] });

it("shapes each sending step's payload with formState, read at that step", async () => {
  const events: ActionEvent[] = [];
  const container = document.createElement("div");
  const root = createRoot(container);
  const response = `$plan = "Free"\nroot = Button("Go", Action([@ToAssistant("a"), @Set($plan, "Pro"), @ToAssistant("b")]))`;
  act(() =>
    root.render(createElement(Renderer, { response, library, onAction: (e) => events.push(e) })),
  );
  await act(async () => container.querySelector("button")!.click());
  expect(events.map((e) => [e.humanFriendlyMessage, e.formState])).toEqual([
    ["a", { shaped: { $plan: "Free" }, page: { $plan: "Free" }, root: "Button" }],
    ["b", { shaped: { $plan: "Pro" }, page: { $plan: "Pro" }, root: "Button" }],
  ]);
  act(() => root.unmount());
});
