import { ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lifecycle, lifecycleControl, mount, settle, type Mounted } from "../testing/components";

describe("render errors", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it("reports a render error of an element unchanged by the last chunk once streaming ends", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount('root = Stack([MaybeThrow("ok")])', { onError: true });
    await m.set('root = Stack([MaybeThrow("boom', true);
    await m.set('root = Stack([MaybeThrow("boom")])', true);
    expect(m.errors.flat().some((e) => e.code === "render-error")).toBe(false);
    await m.set('root = Stack([MaybeThrow("boom")])', false);
    // The failed instance is discarded; a fresh one renders the last good element
    expect(m.fixture.nativeElement.querySelector("b")?.textContent).toBe("ok");
    expect(m.text()).toContain("ok");
    // The first render, the clear when streaming starts, then the error once it ends: no
    // transient [] while the element is still broken
    const renderError = expect.objectContaining({ code: "render-error", component: "MaybeThrow" });
    expect(m.errors).toEqual([[], [], [renderError]]);
    await m.set('root = Stack([MaybeThrow("fixed")])');
    expect(m.text()).toContain("fixed");
    expect(m.errors).toEqual([[], [], [renderError], []]);
  });

  it("keeps reporting a broken element across unrelated state changes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount(
      '$n = 0\nroot = Stack([MaybeThrow("boom"), Button("Inc", @Set($n, $n + 1)), Text("n " + $n)])',
      { onError: true },
    );
    expect(m.errors.length).toBe(1);
    await m.press("Inc");
    await m.press("Inc");
    expect(m.text()).toContain("n 2");
    expect(m.errors.length).toBe(1);
    expect(m.errors[0]!.map((e) => e.code)).toEqual(["render-error"]);
  });

  it("renders nothing for a failed first mount and mounts afresh when the element changes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount('root = Stack([MaybeThrow("boom")])', { onError: true });
    expect(m.fixture.nativeElement.querySelector("b")).toBeNull();
    expect(m.errors.at(-1)?.map((e) => e.code)).toEqual(["render-error"]);
    await m.set('root = Stack([MaybeThrow("ok")])');
    expect(m.text()).toContain("ok");
    expect(m.errors.at(-1)).toEqual([]);
  });
});

// react-lang retries a failed element after the commit registers its queries: an element that
// read its query's result as null while streaming and renders once the query is registered never
// reaches onError.
describe("an element reading a query result after a stream", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  const program = (field: string) =>
    `root = Stack([MaybeThrow(q.${field})])\nq = Query("load", {}, {text: "loading"})`;

  it("reports nothing when it fails only until its query registers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let resolve!: (value: unknown) => void;
    const load = () => new Promise((r) => (resolve = r));
    const m = await mount(program("text"), { onError: true, isStreaming: true, tools: { load } });
    await m.set(program("text"), false);
    expect(m.text()).toContain("loading");
    resolve({ text: "done" });
    await settle(m.fixture);
    m.fixture.detectChanges();
    expect(m.text()).toContain("done");
    expect(m.errors.flat().map((e) => e.code)).not.toContain("render-error");
    expect(m.errors.at(-1)).toEqual([]);
  });

  it("reports a failure that lasts once its query registered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const load = () => new Promise(() => {});
    const m = await mount(program("missing"), {
      onError: true,
      isStreaming: true,
      tools: { load },
    });
    await m.set(program("missing"), false);
    expect(m.errors.at(-1)?.map((e) => e.code)).toEqual(["render-error"]);
  });
});

describe("render error boundaries", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  const nodeOf = (m: Mounted): Element =>
    m.fixture.nativeElement.querySelector("section openui-render-node");

  // The rendered views, without the container's anchor comments. A failed first mount has no
  // view (ViewContainerRef design): it holds its index until a retry renders.
  const shape = (m: Mounted) => [...nodeOf(m).children].map((n) => n.nodeName).join(",");

  it("keeps the index of a first mount that failed while streaming, and retries it at the end", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount('root = Stack([Text("x"), MaybeThrow("boom"', {
      onError: true,
      isStreaming: true,
    });
    await m.set('root = Stack([Text("x"), MaybeThrow("boom"), Text("y")])', true);
    expect(shape(m)).toBe("T-TEXT,T-TEXT");
    await m.set('root = Stack([Text("x"), MaybeThrow("boom"), Text("y")])', false);
    expect(shape(m)).toBe("T-TEXT,T-TEXT");
    expect(m.text()).toBe("xy");
    const renderError = expect.objectContaining({ code: "render-error", component: "MaybeThrow" });
    expect(m.errors).toEqual([[renderError]]);
    await m.set('root = Stack([Text("x"), MaybeThrow("ok"), Text("y")])');
    expect(m.text()).toBe("xoky");
    expect(shape(m)).toBe("T-TEXT,T-MAYBE-THROW,T-TEXT");
    expect(m.errors).toEqual([[renderError], []]);
  });

  it("keeps the index of a failed first mount between its siblings", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount('root = Stack([Text("x"), MaybeThrow("boom"), Text("y")])');
    expect(shape(m)).toBe("T-TEXT,T-TEXT");
    const y = nodeOf(m).lastElementChild;
    await m.set('root = Stack([Text("x"), MaybeThrow("boom"), Text("y"), Text("z")])');
    expect(shape(m)).toBe("T-TEXT,T-TEXT,T-TEXT");
    await m.set('root = Stack([Text("x"), MaybeThrow("ok"), Text("y"), Text("z")])');
    expect(m.text()).toBe("xokyz");
    expect(nodeOf(m).children[2]).toBe(y);
  });

  it("does not clear a failure in ngOnChanges by checking the view again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount('root = Stack([ThrowOnChanges("ok")])', { onError: true });
    await m.set('root = Stack([ThrowOnChanges("boom', true);
    await m.set('root = Stack([ThrowOnChanges("boom")])', true);
    await m.set('root = Stack([ThrowOnChanges("boom")])', false);
    expect(m.text()).toBe("ok");
    const renderError = expect.objectContaining({
      code: "render-error",
      component: "ThrowOnChanges",
    });
    expect(m.errors).toEqual([[], [], [renderError]]);
    await m.set('root = Stack([ThrowOnChanges("fixed")])');
    expect(m.text()).toBe("fixed");
    expect(m.errors).toEqual([[], [], [renderError], []]);
  });

  it("destroys a failed instance before a fresh one renders the last good element", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    lifecycleControl.reset();
    const m = await mount('root = Stack([Lifecycle("ok")])', { onError: true });
    expect(lifecycle).toEqual(["init 1"]);
    await m.set('root = Stack([Lifecycle("boom")])');
    // React discards the failed fiber and mounts lastValidChildren afresh
    expect(lifecycle).toEqual(["init 1", "destroy 1", "init 2"]);
    expect(m.text()).toBe("ok");
    expect(m.errors.at(-1)).toEqual([
      expect.objectContaining({ code: "render-error", component: "Lifecycle" }),
    ]);
    // The next element renders in a probe instance, which then replaces the fallback
    await m.set('root = Stack([Lifecycle("fixed")])');
    expect(lifecycle).toEqual(["init 1", "destroy 1", "init 2", "init 3", "destroy 2"]);
    expect(m.text()).toBe("fixed");
    expect(m.errors.at(-1)).toEqual([]);
  });

  it("keeps the fallback mounted while retries fail, and swaps in the retry once it renders", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    lifecycleControl.reset();
    const program = (text: string) =>
      `$n = 0\nroot = Stack([Lifecycle("${text}"), Button("Inc", @Set($n, $n + 1)), Text("n " + $n)])`;
    const m = await mount(program("ok"), { onError: true });
    await m.set(program("boom"));
    expect(lifecycle).toEqual(["init 1", "destroy 1", "init 2"]);
    const fallback = m.fixture.nativeElement.querySelector("s");
    // Every store change retries in a probe instance; the failed probe is discarded and the
    // fallback stays mounted (focus and local state survive)
    await m.press("Inc");
    await m.press("Inc");
    expect(m.text()).toContain("n 2");
    expect(m.fixture.nativeElement.querySelector("s")).toBe(fallback);
    expect(lifecycle.slice(3)).toEqual(["init 3", "destroy 3", "init 4", "destroy 4"]);
    expect(m.errors.at(-1)?.map((e) => e.code)).toEqual(["render-error"]);
    // A retry that renders replaces the fallback in place
    await m.set(program("fixed"));
    expect(lifecycle.slice(7)).toEqual(["init 5", "destroy 2"]);
    expect(m.text()).toContain("fixed");
    expect(m.errors.at(-1)).toEqual([]);
  });

  it("shows nothing when the last good element throws too, without retrying in a loop", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    lifecycleControl.reset();
    const m = await mount('root = Stack([Lifecycle("ok")])', { onError: true });
    lifecycleControl.throwAll = true;
    await m.set('root = Stack([Lifecycle("boom")])');
    expect(lifecycle).toEqual(["init 1", "destroy 1", "init 2", "destroy 2"]);
    expect(m.fixture.nativeElement.querySelector("s")).toBeNull();
    expect(m.errors.at(-1)).toEqual([
      expect.objectContaining({ code: "render-error", component: "Lifecycle" }),
    ]);
    lifecycleControl.throwAll = false;
    await m.set('root = Stack([Lifecycle("fixed")])');
    expect(lifecycle).toEqual(["init 1", "destroy 1", "init 2", "destroy 2", "init 3"]);
    expect(m.text()).toBe("fixed");
    expect(m.errors.at(-1)).toEqual([]);
  });

  it("reports the render error of a component whose teardown throws too, and leaves no host", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = await mount('root = Stack([Text("x"), BrokenTeardown("a")])', { onError: true });
    expect(shape(m)).toBe("T-TEXT");
    expect(m.errors).toEqual([
      [
        expect.objectContaining({
          code: "render-error",
          message: expect.stringContaining("render boom"),
        }),
      ],
    ]);
  });

  it("emits no transient [] at stream end before a nested element's retry fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const program = 'root = Stack([Stack([Text("x"), MaybeThrow("boom")])])';
    const m = await mount('root = Stack([Stack([Text("x"), MaybeThrow("boom"', {
      onError: true,
      isStreaming: true,
    });
    await m.set(program, true);
    await m.set(program, false);
    const renderError = expect.objectContaining({ code: "render-error", component: "MaybeThrow" });
    expect(m.errors).toEqual([[renderError]]);
    // Errors already reported, then a new stream: one clear, then the error again at its end
    await m.set(program.slice(0, -2), true);
    await m.set(program, true);
    await m.set(program, false);
    expect(m.errors).toEqual([[renderError], [], [renderError]]);
  });

  it("keeps tearing down siblings when one teardown throws", async () => {
    lifecycleControl.reset();
    const handled: unknown[] = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (e: unknown) => handled.push(e) } },
      ],
    });
    const m = await mount('root = Stack([Lifecycle("bad teardown"), Lifecycle("b")])');
    await m.set('root = Stack([Text("x")])');
    expect(lifecycle).toEqual(["init 1", "init 2", "destroy 1", "destroy 2"]);
    expect(shape(m)).toBe("T-TEXT");
    expect(m.text()).toBe("x");
    expect(handled.map((e) => (e as Error).message)).toEqual(["teardown boom"]);
  });

  // Differs from 0.4 (elements are views of a ViewContainerRef): when the whole Renderer is
  // destroyed, its element views are children of its view, so Angular tears them down itself
  // and an ngOnDestroy that throws propagates out of destroy(), as in any Angular view tree. Only
  // the removals the reconciler makes go through ErrorHandler.
  it("lets Angular tear down element views when the Renderer is destroyed", async () => {
    lifecycleControl.reset();
    const m = await mount('root = Stack([Lifecycle("a"), Lifecycle("b")])');
    m.fixture.destroy();
    expect(lifecycle).toEqual(["init 1", "init 2", "destroy 1", "destroy 2"]);
  });
});
