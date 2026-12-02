import { fireEvent } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { renderProgram, settle } from "./fixtures/render.js";

const PROGRAM = 'root = Group("f", [LegacyField("q", "dflt")])';
const input = (view: { container: HTMLElement }) =>
  view.container.querySelector('input[name="q"]') as HTMLInputElement;

describe("0.4-style form fields", () => {
  it("a form name used as getFormName() returned it stores under the real form name", async () => {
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

  it("shows saved state under the real form name", async () => {
    const view = renderProgram(PROGRAM, {
      initialState: { f: { q: { value: "saved", componentType: "LegacyField" } } },
    });
    await settle();
    expect(input(view).value).toBe("saved");
  });

  it("shouldTriggerSaveCallback: false does not save; the next save sends the latest state", async () => {
    const view = renderProgram(PROGRAM);
    await settle();
    for (const value of ["a", "ab", "abc"]) await view.type("q", value);
    expect(view.onStateUpdate).not.toHaveBeenCalled();
    await fireEvent.blur(input(view));
    await settle();
    expect(view.onStateUpdate).toHaveBeenCalledTimes(1);
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({
      f: { q: { value: "abc", componentType: "LegacyField" } },
    });
  });
});
