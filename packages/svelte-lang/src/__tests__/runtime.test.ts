import { describe, expect, it, vi } from "vitest";
import { library } from "./fixtures/library.js";
import { renderProgram, settle } from "./fixtures/render.js";

// The Svelte glue over the lang-core renderer runtime (runtime.svelte.ts): set-default effects,
// store writes made before the runtime mounts, and provider changes.
const output = (view: { container: HTMLElement }, name: string) =>
  view.container.querySelector(`output[data-name="${name}"]`)!.textContent;

describe("renderer runtime glue", () => {
  // A set-default write is a store change, so onStateUpdate reports it like any other.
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

  it("calls no callbacks after unmount while a query is in flight", async () => {
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    const program =
      'root = Box("", [Box(a.v), Box(b.v)])\na = Query("ok", {}, {v: ""})\nb = Query("fail", {}, {v: ""})';
    const view = renderProgram(program, {
      toolProvider: {
        ok: () => new Promise((r) => (resolve = r)),
        fail: () => new Promise((_, r) => (reject = r)),
      },
    });
    await settle();
    expect(resolve).toBeDefined();
    expect(reject).toBeDefined();
    const before = [view.onAction, view.onStateUpdate, view.onError, view.onParseResult].map(
      (spy) => spy.mock.calls.length,
    );
    view.unmount();
    resolve({ v: "late" });
    reject(new Error("late failure"));
    await settle();
    const after = [view.onAction, view.onStateUpdate, view.onError, view.onParseResult].map(
      (spy) => spy.mock.calls.length,
    );
    expect(after).toEqual(before);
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

  it("calls the callbacks passed after mount", async () => {
    const view = renderProgram('root = Box("", [Field("d")])');
    await settle();
    const onStateUpdate = vi.fn();
    const onParseResult = vi.fn();
    await view.update({ onStateUpdate, onParseResult });
    await view.type("d", "typed");
    await view.update({ response: 'root = Box("x", [Field("d")])' });
    await settle();
    expect(onStateUpdate).toHaveBeenCalled();
    expect(onParseResult).toHaveBeenCalled();
    expect(view.onStateUpdate).not.toHaveBeenCalled();
    expect(view.onParseResult).toHaveBeenCalledTimes(1);
  });

  it("keeps typed state when the app echoes each state update back as initialState", async () => {
    const view = renderProgram('root = Box("", [Field("d")])');
    await settle();
    await view.type("d", "typed");
    const state = view.onStateUpdate.mock.lastCall![0];
    await view.update({ initialState: { ...state } });
    await settle();
    expect(view.container.querySelector<HTMLInputElement>('input[name="d"]')!.value).toBe("typed");
    expect(view.onParseResult).toHaveBeenCalledTimes(1);
  });

  it("switches to no tool provider and back without a toolProvider-is-null error", async () => {
    const program = 'root = Box("", [Box(data.v)])\ndata = Query("fetch", {}, {v: "none"})';
    const fetch = vi.fn(async () => ({ v: "fetched" }));
    const view = renderProgram(program, { toolProvider: { fetch } });
    await settle();
    await view.update({ toolProvider: null });
    await settle();
    await view.update({ toolProvider: { fetch } });
    await settle();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(view.container.textContent).toContain("fetched");
    const messages = view.onError.mock.calls.flatMap(([errors]) =>
      errors.map((e: any) => e.message),
    );
    expect(messages.filter((m: string) => m.includes("toolProvider is null"))).toEqual([]);
  });

  it("a new library starts a new message: typed state resets", async () => {
    const view = renderProgram('root = Box("", [Field("d")])');
    await settle();
    await view.type("d", "typed");
    await view.update({ library: library.extend({}) });
    await settle();
    expect(view.container.querySelector<HTMLInputElement>('input[name="d"]')!.value).toBe("");
    expect(view.onParseResult).toHaveBeenCalledTimes(2);
  });
});
