import { describe, expect, it, vi } from "vitest";
import { renderProgram, settle } from "./fixtures/render.js";

// The Svelte glue over the lang-core renderer runtime (runtime.svelte.ts): set-default effects,
// store writes made before the runtime mounts, and provider changes.
const output = (view: { container: HTMLElement }, name: string) =>
  view.container.querySelector(`output[data-name="${name}"]`)!.textContent;

describe("renderer runtime glue", () => {
  // PORTING.md section 5: the write is a store change, so onStateUpdate reports it like any other.
  it("persists a component default once streaming ends", async () => {
    const view = renderProgram('root = Box("", [Defaulted("d", "x")])', { isStreaming: true });
    await settle();
    expect(output(view, "d")).toBe("unset");
    await view.update({ isStreaming: false });
    await settle();
    expect(output(view, "d")).toBe("x");
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({
      d: { value: "x", componentType: "Defaulted" },
    });
  });

  it("shows a default written by a child before the runtime mounted", async () => {
    // A finished response: the child's set-default effect runs before the Renderer mounts
    const view = renderProgram('root = Box("", [Defaulted("d", "first")])');
    await settle();
    expect(output(view, "d")).toBe("first");
  });

  it("never replaces a stored value with a default", async () => {
    const view = renderProgram('root = Box("", [Defaulted("d", "x"), Field("d")])');
    await settle();
    await view.type("d", "typed");
    await view.update({ response: 'root = Box("", [Defaulted("d", "y"), Field("d")])' });
    await settle();
    expect(output(view, "d")).toBe("typed");
  });

  it("calls the current tool provider after the provider changes", async () => {
    const program =
      'root = Box("", [Box(data.v), Probe("Refetch", @Run(data))])\ndata = Query("fetch", {}, {v: ""})';
    const before = vi.fn(async () => ({ v: "before" }));
    const after = vi.fn(async () => ({ v: "after" }));
    const view = renderProgram(program, { toolProvider: { fetch: before } });
    await settle();
    expect(view.container.textContent).toContain("before");
    await view.update({ toolProvider: { fetch: after } });
    await view.click("Refetch");
    expect(after).toHaveBeenCalled();
    expect(view.container.textContent).toContain("after");
  });

  it("delivers each new parse result once, after mount", async () => {
    const view = renderProgram('root = Box("a")');
    await settle();
    const calls = view.onParseResult.mock.calls.length;
    expect(calls).toBe(1);
    await view.update({ onAction: vi.fn() });
    await settle();
    expect(view.onParseResult.mock.calls.length).toBe(calls);
  });
});
