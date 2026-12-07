import { fireEvent } from "@testing-library/svelte";
import { describe, expect, expectTypeOf, it } from "vitest";
import { getFormName, type OpenUIContextValue } from "../lib/index.js";
import { renderProgram, settle } from "./fixtures/render.js";

const PROGRAM = 'root = Group("f", [LegacyField("q", "dflt")])';
const input = (view: { container: HTMLElement }) =>
  view.container.querySelector('input[name="q"]') as HTMLInputElement;

describe("0.4-style form fields", () => {
  it("a form name getFormName() returned stores under the real form name", async () => {
    const view = renderProgram(PROGRAM);
    await settle();
    expect(input(view).value).toBe("dflt");
    await view.type("q", "abc");
    await fireEvent.blur(input(view));
    await settle();
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({
      f: { q: { value: "abc", componentType: "LegacyField" } },
    });
  });

  it("triggerAction given getFormName()'s name sends the form name and its state", async () => {
    const view = renderProgram(PROGRAM);
    await settle();
    await view.type("q", "abc");
    await view.click("Submit q");
    expect(view.onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "continue_conversation",
        formName: "f",
        formState: { f: { q: { value: "abc", componentType: "LegacyField" } } },
      }),
    );
  });

  it("getFormName() returns the name, as in 0.4, and the context methods take it", () => {
    type Name = ReturnType<typeof getFormName>;
    expectTypeOf<Name>().toEqualTypeOf<string | undefined>();
    expectTypeOf<Name>().toMatchTypeOf<Parameters<OpenUIContextValue["getFieldValue"]>[0]>();
    expectTypeOf<Name>().toMatchTypeOf<Parameters<OpenUIContextValue["setFieldValue"]>[0]>();
    expectTypeOf<Name>().toMatchTypeOf<Parameters<OpenUIContextValue["triggerAction"]>[1]>();
  });

  it("shows saved state under the real form name", async () => {
    const view = renderProgram(PROGRAM, {
      initialState: { f: { q: { value: "saved", componentType: "LegacyField" } } },
    });
    await settle();
    expect(input(view).value).toBe("saved");
  });

  // The counts react-lang gives for the same component (react-ui's Input pattern): every store
  // write fires onStateUpdate through the store listener, and a saving write fires it once more.
  it("fires onStateUpdate as react-lang does, whatever shouldTriggerSaveCallback says", async () => {
    const view = renderProgram(PROGRAM, { isStreaming: true });
    await settle();
    expect(view.onStateUpdate).not.toHaveBeenCalled();
    // The default applied when streaming ends (shouldTriggerSaveCallback false)
    await view.update({ isStreaming: false });
    await settle();
    expect(view.onStateUpdate).toHaveBeenCalledTimes(1);
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({
      f: { q: { value: "dflt", componentType: "LegacyField" } },
    });
    // A write with shouldTriggerSaveCallback false
    await view.type("q", "a");
    expect(view.onStateUpdate).toHaveBeenCalledTimes(2);
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({
      f: { q: { value: "a", componentType: "LegacyField" } },
    });
    // A write with shouldTriggerSaveCallback true: the listener and the save
    await fireEvent.blur(input(view));
    await settle();
    expect(view.onStateUpdate).toHaveBeenCalledTimes(4);
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({
      f: { q: { value: "a", componentType: "LegacyField" } },
    });
  });

  it("a default applied before the renderer mounts fires no onStateUpdate, as in react-lang", async () => {
    const view = renderProgram(PROGRAM);
    await settle();
    expect(input(view).value).toBe("dflt");
    expect(view.onStateUpdate).not.toHaveBeenCalled();
  });
});
