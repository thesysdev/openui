import { flushSync, mount, unmount } from "svelte";
import { describe, expect, it, vi } from "vitest";
import Renderer from "../lib/Renderer.svelte";
import { library } from "./fixtures/library.js";
import { liveProps } from "./fixtures/liveProps.svelte.js";
import { renderProgram, settle } from "./fixtures/render.js";

const program = (label: string, fail: boolean) => `root = Box("", [Thrower("${label}", ${fail})])`;
const codes = (view: { onError: { mock: { calls: unknown[][] } } }) =>
  (view.onError.mock.calls.at(-1)![0] as { code: string }[]).map((e) => e.code);

describe("element error boundary", () => {
  it("keeps the last good render and recovers when the element changes", async () => {
    const view = renderProgram(program("one", false));
    expect(view.container.textContent).toBe("one");
    await view.update({ response: program("two", true) });
    await settle();
    expect(view.container.textContent).toBe("one");
    await view.update({ response: program("three", false) });
    await settle();
    expect(view.container.textContent).toBe("three");
    await view.update({ response: program("four", true) });
    await settle();
    expect(view.container.textContent).toBe("three");
  });

  it("shows the last good element with its own component", async () => {
    const view = renderProgram('root = Box("", [Box("one")])');
    await view.update({ response: program("two", true) });
    await settle();
    expect(view.container.querySelector('[data-label="one"]')?.textContent).toBe("one");
  });

  it("keeps the last good render when a component throws in an effect", async () => {
    const view = renderProgram('root = Box("", [Thrower("one")])');
    await view.update({ response: 'root = Box("", [Thrower("two", true, true)])' });
    await settle();
    expect(view.container.textContent).toBe("one");
  });

  it("reports render-error in the update that threw", async () => {
    const view = renderProgram(program("one", false));
    await view.update({ response: program("two", true) });
    await settle();
    expect(codes(view)).toContain("render-error");
  });

  it("does not report while streaming, and retries and reports when the stream ends", async () => {
    const view = renderProgram(program("one", false), { isStreaming: true });
    await view.update({ response: program("two", true) });
    await settle();
    const streamed = view.onError.mock.calls.flatMap(([errors]) => errors);
    expect(streamed.map((e: { code: string }) => e.code)).not.toContain("render-error");

    await view.update({ isStreaming: false });
    await settle();
    expect(codes(view)).toContain("render-error");
  });

  // Svelte calls onerror from its task queue after the failing flush: changes that land
  // before it must still retry the element.
  it("retries when the store changes in the flush that threw", async () => {
    const element = (label: string, version: number) =>
      `root = Box("", [Thrower("${label}", false, false, "$broken"), Setter("$broken", false, ${version})])`;
    const view = renderProgram(element("old", 1));
    // $broken is set before rendering and cleared by Setter's effect after it, in one flush
    await view.update({ response: element("new", 2), initialState: { $broken: true } });
    await settle();
    expect(view.container.textContent).toBe("new");
  });

  it("does not report a streaming error when streaming ends before it is handled", async () => {
    const onError = vi.fn();
    const props = liveProps(
      { library, onError },
      { response: 'root = Box("", [Thrower("ok")])', isStreaming: true },
    );
    const app = mount(Renderer, { target: document.body, props });
    flushSync();
    props.response = 'root = Box("", [Thrower("done", false, false, null, true)])';
    // Runs after the failing flush, before Svelte's queued onerror
    queueMicrotask(() => (props.isStreaming = false));
    await settle();
    expect(document.body.textContent).toBe("done");
    const reported = onError.mock.calls.flatMap(([errors]) => errors);
    expect(reported.map((e: { code: string }) => e.code)).not.toContain("render-error");
    unmount(app);
  });

  it("keeps reporting a broken element when only a sibling changes", async () => {
    const view = renderProgram('root = Box("", [Thrower("x", true), Box("a")])');
    await settle();
    await view.update({ response: 'root = Box("", [Thrower("x", true), Box("b")])' });
    await settle();
    expect(view.container.textContent).toContain("b");
    expect(codes(view)).toContain("render-error");
  });

  it("keeps reporting a broken element while the user types", async () => {
    const view = renderProgram('root = Box("", [Thrower("x", true), Field("q", $q)])\n$q = ""');
    await settle();
    await view.type("q", "hello");
    expect(view.onStateUpdate).toHaveBeenCalled();
    expect(codes(view)).toContain("render-error");
  });

  it("reports render errors of a stored message whose scripts bundle is invalid", async () => {
    const view = renderProgram(
      ']]>openui:content\nroot = Box("", [Thrower("x", true)])\n]]>openui:scripts {"count":2}\n[]\n]]>openui:end\n',
    );
    await settle();
    expect(codes(view)).toEqual(expect.arrayContaining(["parse-failed", "render-error"]));
  });

  it("shows nothing when the last good element throws again in the fallback", async () => {
    // The fallback's effect throws into the same boundary: without clearing it, it loops
    const view = renderProgram(
      'root = Box("", [Thrower("ok", false, true, "$broken"), Field("b", $broken)])\n$broken = ""',
    );
    expect(view.container.textContent).toBe("ok");
    await view.type("b", "yes");
    expect(view.container.querySelector("span")).toBeNull();
    expect(codes(view)).toContain("render-error");
  });

  // A new library starts a new message, so these tests take the component away from the same
  // library object: the element's boundary sees its component go (RenderNode's `!Comp` branch).
  function libraryWithRemovableThrower() {
    const own = library.extend({});
    const thrower = own.components["Thrower"]!;
    return {
      library: own,
      remove: () => {
        (own.components as Record<string, unknown>)["Thrower"] = {
          ...thrower,
          component: undefined,
        };
      },
      restore: () => {
        (own.components as Record<string, unknown>)["Thrower"] = thrower;
      },
    };
  }

  it("forgets a failure when the element loses its component, and renders it again later", async () => {
    const own = libraryWithRemovableThrower();
    const view = renderProgram(program("x", true), { library: own.library });
    await settle();
    expect(codes(view)).toContain("render-error");
    own.remove();
    await view.update({ response: program("x2", true) });
    await settle();
    expect(view.container.textContent).toBe("");
    own.restore();
    await view.update({ response: program("y", false) });
    await settle();
    expect(view.container.textContent).toBe("y");
    expect(codes(view)).not.toContain("render-error");
  });

  it("drops a failed element's error when it unmounts", async () => {
    const view = renderProgram(program("x", true));
    await settle();
    expect(codes(view)).toContain("render-error");
    await view.update({ response: 'root = Box("gone", [])' });
    await settle();
    expect(view.container.textContent).toBe("gone");
    expect(codes(view)).not.toContain("render-error");
  });

  it("drops a failed element's error when it loses its component", async () => {
    const own = libraryWithRemovableThrower();
    const view = renderProgram(program("x", true), { library: own.library });
    await settle();
    expect(codes(view)).toContain("render-error");
    own.remove();
    // A new statement re-runs the aggregation, so a stale error would show in this call
    await view.update({ response: program("x", true) + '\nextra = Box("e")' });
    await settle();
    expect(codes(view)).not.toContain("render-error");
  });

  it("drops an old error when a streamed response fails transiently and ends valid", async () => {
    const view = renderProgram(program("old", true));
    await settle();
    expect(codes(view)).toContain("render-error");
    await view.update({ isStreaming: true, response: program("streaming", true) });
    await settle();
    const callsBeforeEnd = view.onError.mock.calls.length;
    await view.update({ isStreaming: false, response: program("valid", false) });
    await settle();
    expect(view.container.textContent).toBe("valid");
    const afterEnd = view.onError.mock.calls.slice(callsBeforeEnd).flatMap(([errors]) => errors);
    expect(afterEnd.map((e: { code: string }) => e.code)).not.toContain("render-error");
  });

  // react-lang retries a failed element after the commit registers its queries: a chart that
  // read its query's result as null while streaming and renders once the query is registered
  // never reaches onError.
  describe("an element reading a query result after a stream", () => {
    const program = (field: string) =>
      `root = Box("", [Rows(q.${field})])\nq = Query("load", {}, {rows: []})`;
    const renderErrors = (view: { onError: { mock: { calls: unknown[][] } } }) =>
      view.onError.mock.calls
        .flatMap(([errors]) => errors as { code: string }[])
        .filter((e) => e.code === "render-error");

    it("reports nothing when it fails only until its query registers", async () => {
      let resolve!: (value: unknown) => void;
      const load = () => new Promise((r) => (resolve = r));
      const view = renderProgram(program("rows"), { isStreaming: true, toolProvider: { load } });
      await settle();
      await view.update({ isStreaming: false });
      await settle();
      expect(view.container.textContent).toBe("");
      resolve({ rows: [1, 2] });
      await settle();
      expect(view.container.textContent).toBe("1,2");
      expect(renderErrors(view)).toEqual([]);
      expect(view.onError).toHaveBeenLastCalledWith([]);
    });

    it("reports a failure that lasts once its query registered", async () => {
      const load = () => new Promise(() => {});
      const view = renderProgram(program("missing"), { isStreaming: true, toolProvider: { load } });
      await settle();
      await view.update({ isStreaming: false });
      await settle();
      expect(codes(view)).toEqual(["render-error"]);
    });
  });
});

describe("a component whose effect cleanup throws", () => {
  const removedErrors = (view: { onError: { mock: { calls: unknown[][] } } }) =>
    (view.onError.mock.calls.at(-1)![0] as { code: string; component?: string }[]).map((e) => [
      e.code,
      e.component,
    ]);

  it("is removed from inside an element, the new reply shows, and the error names it", async () => {
    const view = renderProgram(
      'root = Box("", [Box("a", [Thrower("gone", false, false, null, false, true)]), Box("b")])',
    );
    expect(view.container.textContent).toBe("agoneb");
    await view.update({ response: 'root = Box("", [Box("a"), Box("c")])' });
    await settle();
    expect(view.container.textContent).toBe("ac");
    expect(removedErrors(view)).toEqual([["render-error", "Thrower"]]);
    // Cleared once the element changes again
    await view.update({ response: 'root = Box("", [Box("a2"), Box("c")])' });
    await settle();
    expect(view.onError.mock.calls.at(-1)![0]).toEqual([]);
  });

  it("is replaced, the new reply shows, and the error names that component", async () => {
    const view = renderProgram(
      'root = Box("", [Thrower("gone", false, false, null, false, true), Box("sibling")])',
    );
    expect(view.container.textContent).toBe("gonesibling");
    await view.update({ response: 'root = Box("", [Box("new")])' });
    await settle();
    expect(view.container.textContent).toBe("new");
    expect(removedErrors(view)).toEqual([["render-error", "Thrower"]]);
  });
});
