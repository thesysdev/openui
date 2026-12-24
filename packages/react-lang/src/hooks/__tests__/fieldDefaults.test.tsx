// @vitest-environment jsdom
import type { ActionEvent } from "@openuidev/lang-core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { FormNameContext, useFormName, useOpenUI, useTriggerAction } from "../../context";
import { createLibrary, defineComponent } from "../../library";
import { Renderer } from "../../Renderer";
import { reactive } from "../../runtime/reactive";
import { useStateField } from "../useStateField";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let click: () => void | Promise<void> = () => {};
let setField: (name: string, value: unknown) => void = () => {};
let snapshot: () => Record<string, unknown> = () => ({});

const Stack = defineComponent({
  name: "Stack",
  description: "",
  props: z.object({ children: z.array(z.any()) }),
  component: ({ props, renderNode }) => <div>{renderNode(props.children)}</div>,
});

const Form = defineComponent({
  name: "Form",
  description: "",
  props: z.object({ name: z.string(), children: z.array(z.any()) }),
  component: ({ props, renderNode }) => (
    <FormNameContext.Provider value={props.name as string}>
      {renderNode(props.children)}
    </FormNameContext.Provider>
  ),
});

const fieldSetters = new Map<string, (value: unknown) => void>();
const fieldValues = new Map<string, unknown>();

const Field = defineComponent({
  name: "Field",
  description: "",
  props: z.object({
    name: z.string(),
    defaultValue: z.any().optional(),
    value: reactive(z.any().optional()),
  }),
  component: ({ props }) => {
    const field = useStateField(props.name as string, props.value, props.defaultValue);
    fieldSetters.set(props.name as string, field.setValue);
    fieldValues.set(props.name as string, field.value);
    return <span>{String(field.value)}</span>;
  },
});

const Btn = defineComponent({
  name: "Btn",
  description: "",
  props: z.object({ label: z.string() }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    const formName = useFormName();
    const { store } = useOpenUI();
    click = () => trigger(props.label as string, formName);
    snapshot = () => store.getSnapshot();
    setField = (name, value) => fieldSetters.get(name)?.(value);
    return <button>{props.label as string}</button>;
  },
});

const library = createLibrary({ components: [Stack, Form, Field, Btn], root: "Stack" });

/** Renders `root = Stack([...])` from the statements, runs `before`, clicks the one `Btn`. */
async function clickOnce(statements: string[], before?: () => void): Promise<ActionEvent> {
  fieldSetters.clear();
  fieldValues.clear();
  const events: ActionEvent[] = [];
  const root = createRoot(document.createElement("div"));
  act(() => {
    root.render(
      <Renderer
        library={library}
        response={statements.join("\n")}
        isStreaming={false}
        onAction={(e) => events.push(e)}
      />,
    );
  });
  if (before) act(before);
  await act(() => click());
  act(() => root.unmount());
  expect(events).toHaveLength(1);
  return events[0];
}

describe("field defaults in the form state", () => {
  it("sends the default of an untouched field without writing it to the store", async () => {
    let stored: Record<string, unknown> = {};
    const event = await clickOnce(
      [`root = Stack([f])`, `f = Form("plan", [Field("plan", "free"), Btn("Submit")])`],
      () => {
        stored = snapshot();
      },
    );
    expect(event.formState).toEqual({ plan: { plan: { value: "free" } } });
    expect(stored).toEqual({});
  });

  it("sends the value set through setValue instead of the default", async () => {
    const event = await clickOnce(
      [`root = Stack([f])`, `f = Form("plan", [Field("plan", "free"), Btn("Submit")])`],
      () => setField("plan", "pro"),
    );
    expect(event.formState).toEqual({ plan: { plan: { value: "pro" } } });
  });

  it("sends only the default of the field a condition shows", async () => {
    const event = await clickOnce([
      `$show = true`,
      `root = Stack([f])`,
      `f = Form("order", [$show ? Field("speed", "fast") : Field("store", "riga"), Btn("Submit")])`,
    ]);
    expect(event.formState).toEqual({ order: { speed: { value: "fast" } } });
  });

  it("puts the default of a field outside a form at the top level", async () => {
    const event = await clickOnce([`root = Stack([Field("plan", "free"), Btn("Submit")])`]);
    expect(event.formState).toEqual({ plan: { value: "free" } });
  });

  it("adds the defaults of a form to the whole store for a button outside it", async () => {
    const event = await clickOnce([
      `root = Stack([Form("plan", [Field("plan", "free")]), Btn("Submit")])`,
    ]);
    expect(event.formState).toEqual({ plan: { plan: { value: "free" } } });
  });

  it("returns a literal value instead of the default and sends neither", async () => {
    const event = await clickOnce([
      `root = Stack([f])`,
      `f = Form("plan", [Field("plan", "free", "pro"), Btn("Submit")])`,
    ]);
    expect(fieldValues.get("plan")).toBe("pro");
    expect(event.formState).toEqual({});
  });

  it("returns the value of a bound $variable and adds nothing", async () => {
    const event = await clickOnce([
      `$plan = null`,
      `root = Stack([Field("plan", "free", $plan), Btn("Submit")])`,
    ]);
    expect(fieldValues.get("plan")).toBeNull();
    expect(event.formState).toEqual({ $plan: null });
  });
});
