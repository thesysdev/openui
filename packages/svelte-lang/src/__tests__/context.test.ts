import { describe, expect, it } from "vitest";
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
