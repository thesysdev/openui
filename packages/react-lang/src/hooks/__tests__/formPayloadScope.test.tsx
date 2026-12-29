// @vitest-environment jsdom
import type { ActionEvent } from "@openuidev/lang-core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { FormNameContext, useFormName, useTriggerAction } from "../../context";
import { createLibrary, defineComponent } from "../../library";
import { Renderer } from "../../Renderer";
import { reactive } from "../../runtime/reactive";
import { useStateField } from "../useStateField";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Renders the program, clicks the button labelled `label`, and returns the action events. */
async function click(
  response: string,
  label: string,
  initialState?: Record<string, unknown>,
): Promise<ActionEvent[]> {
  const clicks = new Map<string, () => void | Promise<void>>();
  const Btn = defineComponent({
    name: "Btn",
    description: "",
    props: z.object({ label: z.string() }),
    component: ({ props }) => {
      const trigger = useTriggerAction();
      const formName = useFormName();
      clicks.set(props.label as string, () => trigger(props.label as string, formName));
      return <button>{props.label as string}</button>;
    },
  });
  const Form = defineComponent({
    name: "Form",
    description: "",
    props: z.object({ name: z.string(), children: z.array(z.any()) }),
    component: ({ props, renderNode }) => (
      <FormNameContext.Provider value={props.name as string}>
        <form>{renderNode(props.children)}</form>
      </FormNameContext.Provider>
    ),
  });
  const Stack = defineComponent({
    name: "Stack",
    description: "",
    props: z.object({ children: z.array(z.any()) }),
    component: ({ props, renderNode }) => <div>{renderNode(props.children)}</div>,
  });
  const Field = defineComponent({
    name: "Field",
    description: "",
    props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
    component: ({ props }) => {
      const field = useStateField(props.name as string, props.value);
      return <input value={(field.value as string) ?? ""} readOnly />;
    },
  });
  const library = createLibrary({ components: [Stack, Form, Btn, Field], root: "Stack" });
  const events: ActionEvent[] = [];
  const root = createRoot(document.createElement("div"));
  act(() => {
    root.render(
      <Renderer
        library={library}
        response={response}
        isStreaming={false}
        initialState={initialState}
        onAction={(e) => events.push(e)}
      />,
    );
  });
  await act(() => clicks.get(label)!());
  act(() => root.unmount());
  return events;
}

const PAGE = [
  `root = Stack([plan, other, outside])`,
  `$tab = "a"`,
  `plan = Form("plan", [Btn("Submit plan")])`,
  `other = Form("other", [Btn("Submit other")])`,
  `outside = Btn("Outside")`,
].join("\n");

const OTHER = { other: { note: { value: "hi", componentType: "input" } } };

describe("the form state an action carries", () => {
  it("is only the page's $variables while the button's form has no values", async () => {
    const events = await click(PAGE, "Submit plan", OTHER);
    expect(events[0].formName).toBe("plan");
    expect(events[0].formState).toEqual({ $tab: "a" });
  });

  it("carries the $variables of a form whose fields are bound to them", async () => {
    const response = [
      `root = Stack([trip, other])`,
      `$pace = "Packed"`,
      `trip = Form("trip", [Field("pace", $pace), Btn("Plan")])`,
      `other = Form("other", [Btn("Submit other")])`,
    ].join("\n");
    const events = await click(response, "Plan", OTHER);
    expect(events[0].formState).toEqual({ $pace: "Packed" });
  });

  it("is the whole store for a button outside any form", async () => {
    const events = await click(PAGE, "Outside", OTHER);
    expect(events[0].formState).toEqual({ $tab: "a", ...OTHER });
  });
});
