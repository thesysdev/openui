import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import type { OpenUIContextValue } from "../lib/index.js";
import Defaulted from "./fixtures/Defaulted.svelte";
import HandBuilt from "./fixtures/HandBuilt.svelte";
import { library } from "./fixtures/library.js";
import { probes } from "./fixtures/probes.js";
import { renderProgram, settle } from "./fixtures/render.js";

const live = (view: { container: HTMLElement }) => view.container.querySelector("output")!;

// Each field of `const ui = getOpenUIContext()` read in markup follows the renderer.
describe("getOpenUIContext() fields are live", () => {
  it("ui.isStreaming", async () => {
    const view = renderProgram('root = Box("", [Live()])', { isStreaming: true });
    expect(live(view).getAttribute("data-streaming")).toBe("true");
    await view.update({ isStreaming: false });
    expect(live(view).getAttribute("data-streaming")).toBe("false");
  });

  it("ui.isQueryLoading", async () => {
    let resolve!: (value: unknown) => void;
    const load = () => new Promise((r) => (resolve = r));
    const view = renderProgram(
      'root = Box("", [Live(), Box(q.v)])\nq = Query("load", {}, {v: ""})',
      {
        toolProvider: { load },
      },
    );
    await settle();
    expect(live(view).getAttribute("data-loading")).toBe("true");
    resolve({ v: "done" });
    await settle();
    expect(live(view).getAttribute("data-loading")).toBe("false");
    expect(view.container.textContent).toContain("done");
  });

  it("ui.formName, and getFormName() as a string", async () => {
    const view = renderProgram('root = Box("", [Live()])');
    expect(live(view).getAttribute("data-form")).toBe("-");
    expect(live(view).textContent).toBe("no-form");
    await view.update({ response: 'root = Group("f", [Live()])' });
    expect(live(view).getAttribute("data-form")).toBe("f");
    expect(live(view).textContent).toBe("in-form");
    await view.update({ response: 'root = Group("g", [Live()])' });
    expect(live(view).getAttribute("data-form")).toBe("g");
  });

  it("ui.getFieldValue and ui.triggerAction use the form", async () => {
    const view = renderProgram(
      'root = Group("f", [Live("q"), LegacyField("q"), Probe("Send", @ToAssistant("s"))])',
    );
    await view.type("q", "abc");
    expect(live(view).getAttribute("data-value")).toBe("abc");
    await view.click("Send");
    expect(view.events()[0]![1]).toMatchObject({ formName: "f" });
  });
});

describe("a context built from getOpenUIContext()", () => {
  it("spread into setOpenUIContext keeps every member, so children render and act", async () => {
    const view = renderProgram('root = Box("", [Wrap([Probe("Go")])])');
    await settle();
    expect(view.onError.mock.calls.at(-1)?.[0] ?? []).toEqual([]);
    await view.click("Go");
    expect(probes.wrapped).toEqual(["Go"]);
    expect(view.events().map(([type]) => type)).toEqual(["continue_conversation"]);
  });
});

it("useSetDefaultValue under a context built by hand writes the default with its setFieldValue", () => {
  const values: Record<string, unknown> = {};
  const setFieldValue = vi.fn(
    (_form, _type, name: string, value: unknown) => (values[name] = value),
  );
  const ctx = {
    library,
    isStreaming: false,
    triggerAction: () => {},
    getFieldValue: (_form: unknown, name: string) => values[name],
    setFieldValue,
  } as unknown as OpenUIContextValue;
  render(HandBuilt, {
    props: { Child: Defaulted, childProps: { name: "a", initial: "x" }, ctx },
  });
  flushSync();
  expect(setFieldValue).toHaveBeenCalledWith(undefined, "Defaulted", "a", "x", false);
});
