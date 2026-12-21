import { describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../../../library";
import { action } from "../../../parser/builtins";
import type { ElementNode, OpenUIError } from "../../../parser/types";
import { isReactiveSchema, markReactive } from "../../../reactive";
import {
  createFieldValidator,
  createRendererRuntime,
  reactive,
  rendersSame,
  type FieldErrors,
  type FieldErrorsCell,
  type RenderFailure,
  type RendererCallbacks,
  type ToolProviderInput,
} from "../../runtime";
import { resolveStateField } from "../../state-field";
import { createHeadlessRenderer, type HeadlessInputs } from "./headless";

const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.any() }),
  description: "",
  component: null as any,
});
const Button = defineComponent({
  name: "Button",
  props: z.object({ label: z.string(), action: action().optional() }),
  description: "",
  component: null as any,
});
const Stack = defineComponent({
  name: "Stack",
  props: z.object({ children: z.array(z.union([Text.ref, Button.ref])) }),
  description: "",
  component: null as any,
});
const library = createLibrary({ root: "Stack", components: [Stack, Text, Button] });

const COUNTER = [
  "$count = 0",
  "root = Stack([t, b])",
  't = Text("Count: " + $count)',
  'b = Button("Add", @Set($count, $count + 1))',
].join("\n");

const inputs = (over: Partial<HeadlessInputs> = {}): HeadlessInputs => ({
  response: COUNTER,
  isStreaming: false,
  library,
  ...over,
});

/** A runtime over the test library; the provider is read through `tools.current`. */
function create(
  callbacks: RendererCallbacks = {},
  tools: { current?: ToolProviderInput } = {},
  initialState?: Record<string, unknown>,
) {
  return createRendererRuntime({
    library,
    initialState: () => initialState,
    toolProvider: () => tools.current,
    callbacks: () => callbacks,
  });
}

function child(root: ElementNode | null, i: number): ElementNode {
  return (root!.props.children as ElementNode[])[i]!;
}

describe("createRendererRuntime", () => {
  it("render is pure and memoized", () => {
    const onStateUpdate = vi.fn();
    const rt = create({ onStateUpdate });
    const notified = vi.fn();
    rt.subscribe(notified);
    const a = rt.render(COUNTER, false);
    const b = rt.render(COUNTER, false);
    expect(b).toBe(a);
    expect(a.view.store.getSnapshot()).toEqual({});
    expect(notified).not.toHaveBeenCalled();
    expect(onStateUpdate).not.toHaveBeenCalled();
  });

  it("keeps the view while text streams in and after a store change", () => {
    const rt = create();
    const first = rt.render(COUNTER.slice(0, 30), true);
    const second = rt.render(COUNTER.slice(0, 60), true);
    expect(second).not.toBe(first);
    expect(second.view).toBe(first.view);
    const done = rt.render(COUNTER, false);
    expect(done.view).not.toBe(first.view); // isStreaming changed
    done.view.setFieldValue(undefined, undefined, "$count", 5, false);
    const after = rt.render(COUNTER, false);
    expect(after.view).toBe(done.view);
    expect(after.tree).not.toBe(done.tree);
  });

  it("does nothing on commit before mount", () => {
    const onParseResult = vi.fn();
    const rt = create({ onParseResult });
    rt.render(COUNTER, false);
    rt.commit();
    expect(onParseResult).not.toHaveBeenCalled();
  });

  it("commit is keyed: a repeated commit delivers the parse result once", () => {
    const onParseResult = vi.fn();
    const rt = create({ onParseResult });
    rt.render(COUNTER, false);
    rt.mount();
    rt.commit();
    rt.commit();
    expect(onParseResult).toHaveBeenCalledTimes(1);
    expect(onParseResult.mock.calls[0]![0]).toBe(rt.getParseResult());
  });

  it("reads callbacks live", () => {
    let calls = 0;
    const callbacks: RendererCallbacks = { onParseResult: () => {} };
    const rt = create(callbacks);
    rt.render(COUNTER, false);
    rt.mount();
    callbacks.onParseResult = () => calls++;
    rt.render(COUNTER + "\n", false);
    rt.commit();
    expect(calls).toBe(1);
  });

  it("ignores render errors while streaming and reports them after", () => {
    const onError = vi.fn();
    const rt = create({ onError });
    const failure = { component: "Chart", error: new Error("boom") };
    const error = expect.objectContaining({ message: "Component Chart render failed: boom" });
    rt.render(COUNTER, true);
    rt.mount();
    rt.setRenderError({}, failure);
    rt.render(COUNTER, false);
    rt.commit();
    expect(onError).not.toHaveBeenCalledWith(expect.arrayContaining([error]));

    rt.setRenderError({}, failure);
    rt.render(COUNTER + "\n", false);
    rt.commit();
    expect(onError).toHaveBeenLastCalledWith(expect.arrayContaining([error]));
  });

  it("a remount registers mutations and queries again", async () => {
    const program = [
      "root = Stack([t])",
      'q = Query("load", {}, {n: 0})',
      'm = Mutation("save", {})',
      't = Text("n=" + q.n)',
    ].join("\n");
    const load = vi.fn(async () => ({ n: 1 }));
    const save = vi.fn(async () => ({ ok: true }));
    const rt = create({}, { current: { load, save } });
    const { view } = rt.render(program, false);
    rt.mount();
    rt.unmount();
    rt.mount();
    expect(await view.queryManager.fireMutation("m", {})).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    view.queryManager.invalidate();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    rt.unmount();
  });
});

describe("the commit reports what the render saw (react-lang's effect order)", () => {
  it("an edit that removes a failed query reports the old query error, then []", async () => {
    const log: string[] = [];
    const msg = createHeadlessRenderer({
      onError: (errors) => log.push(`onError ${errors.map((e) => e.code).join(",")}`),
      onParseResult: () => log.push("onParseResult"),
    });
    msg.update(inputs({ response: 'q = Query("missing", {}, {n: 0})', toolProvider: {} }));
    await vi.waitFor(() => expect(log.at(-1)).toBe("onError no-root,tool-not-found"));
    log.length = 0;
    msg.update(inputs({ response: "root = Stack([])", toolProvider: {} }));
    await msg.settled();
    // The edit's render still read the query error; the commit clears it, the next render reports [].
    expect(log).toEqual(["onError tool-not-found", "onParseResult", "onError "]);
    msg.unmount();
  });
});

describe("createHeadlessRenderer", () => {
  it("applies state defaults at mount without firing onStateUpdate", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessRenderer({ onStateUpdate });
    const tree = msg.update(inputs());
    expect(child(tree.root, 0).props.text).toBe("Count: 0");
    expect(onStateUpdate).not.toHaveBeenCalled();
    msg.unmount();
  });

  it("runs an action through the view and re-renders after the store change", async () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessRenderer({ onStateUpdate });
    const tree = msg.update(inputs());
    const button = child(tree.root, 1);
    await msg.view()!.triggerAction("Add", undefined, button.props.action as never);
    await msg.settled();
    expect(child(msg.tree()!.root, 0).props.text).toBe("Count: 1");
    expect(onStateUpdate).toHaveBeenCalledTimes(1);
    expect(onStateUpdate.mock.calls[0]![0]).toMatchObject({ $count: 1 });
    msg.unmount();
  });

  it("keeps static elements identical across a store change", async () => {
    const msg = createHeadlessRenderer({});
    const before = msg.update(inputs());
    const button = child(before.root, 1);
    await msg.view()!.triggerAction("Add", undefined, button.props.action as never);
    await msg.settled();
    const after = msg.tree()!;
    expect(rendersSame(child(after.root, 1), button)).toBe(true);
    expect(rendersSame(child(after.root, 0), child(before.root, 0))).toBe(false);
    msg.unmount();
  });

  it("calls a query's tool once, re-renders with its result and reads a swapped provider on the next fetch", async () => {
    const program = [
      "root = Stack([t])",
      'data = Query("load", {}, {n: 0})',
      't = Text("n=" + data.n)',
    ].join("\n");
    const first = vi.fn(async () => ({ n: 1 }));
    const second = vi.fn(async () => ({ n: 2 }));
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program, toolProvider: { load: first } }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=1"));
    expect(first).toHaveBeenCalledTimes(1);
    const manager = msg.view()!.queryManager;

    msg.update(inputs({ response: program, toolProvider: { load: second } }));
    // A new provider object keeps the query manager and its results; the next fetch reads it.
    expect(msg.view()!.queryManager).toBe(manager);
    expect(second).not.toHaveBeenCalled();
    manager.invalidate();
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=2"));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    msg.unmount();
  });

  it("ignores updates after unmount", () => {
    const onParseResult = vi.fn();
    const msg = createHeadlessRenderer({ onParseResult });
    const tree = msg.update(inputs());
    msg.unmount();
    expect(msg.update(inputs({ response: COUNTER + "\n" }))).toBe(tree);
    expect(onParseResult).toHaveBeenCalledTimes(1);
  });
});

describe("applyDefault", () => {
  it("writes a default once and never while streaming", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessRenderer({ onStateUpdate });
    const streaming = createHeadlessRenderer({});
    const request = {
      formName: "f",
      componentType: "Input",
      name: "x",
      existingValue: undefined,
      defaultValue: "d",
    };
    streaming.update(inputs({ isStreaming: true }));
    streaming.view()!.applyDefault(request);
    expect(streaming.view()!.getFieldValue("f", "x")).toBeUndefined();

    msg.update(inputs());
    msg.view()!.applyDefault(request);
    expect(msg.view()!.getFieldValue("f", "x")).toBe("d");
    msg.view()!.applyDefault({ ...request, existingValue: "d", defaultValue: "e" });
    expect(msg.view()!.getFieldValue("f", "x")).toBe("d");
    // As react-lang 1.2: a component default is a store write, so the store listener reports it
    // (once); declared `$var` defaults never do (see "applies state defaults at mount").
    expect(onStateUpdate).toHaveBeenCalledTimes(1);
    msg.unmount();
    streaming.unmount();
  });
});

describe("createFieldValidator", () => {
  function cell() {
    let value: FieldErrors = {};
    return {
      get: () => value,
      update: (next: FieldErrors | ((prev: FieldErrors) => FieldErrors)) => {
        value = typeof next === "function" ? next(value) : next;
      },
    };
  }

  it("validates registered fields on submit with the raw field value", () => {
    const errors = cell();
    const v = createFieldValidator(errors);
    let email: unknown = { value: "nope", componentType: "Input" };
    v.registerField("email", [{ type: "email" } as never], () => email);
    expect(v.validateForm()).toBe(false);
    expect(v.getFieldError("email")).toBeTruthy();
    email = { value: "a@b.co", componentType: "Input" };
    expect(v.validateForm()).toBe(true);
    expect(v.getFieldError("email")).toBeUndefined();
  });

  it("keeps the same record when clearing an absent error", () => {
    const errors = cell();
    const v = createFieldValidator(errors);
    const before = errors.get();
    v.clearFieldError("x");
    expect(errors.get()).toBe(before);
  });
});

describe("tool lookup", () => {
  const program = (tool: string) =>
    `root = Stack([t])\nq = Query("${tool}", {}, {n: 0})\nt = Text("n=" + q.n)`;

  it("a class instance's prototype methods are tools", async () => {
    class Tools {
      async load() {
        return { n: 7 };
      }
    }
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program("load"), toolProvider: new Tools() as never }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=7"));
    msg.unmount();
  });

  it("an own tool named like a prototype member is called", async () => {
    const constructor = vi.fn(async () => ({ n: 3 }));
    const provider = Object.defineProperty({}, "constructor", {
      value: constructor,
      enumerable: true,
    });
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program("constructor"), toolProvider: provider }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=3"));
    msg.unmount();
  });
});

describe("render errors re-report", () => {
  const boom = { component: "Chart", error: new Error("boom") };
  const bang = { component: "Table", error: "bang" };
  const boomError: OpenUIError = {
    source: "runtime",
    code: "render-error",
    component: "Chart",
    message: "Component Chart render failed: boom",
  };
  const bangError: OpenUIError = {
    source: "runtime",
    code: "render-error",
    component: "Table",
    message: "Component Table render failed: bang",
  };
  const flush = () => new Promise<void>((r) => queueMicrotask(r));

  it("a render error set after the commit reaches onError", async () => {
    const onError = vi.fn();
    const msg = createHeadlessRenderer({ onError });
    msg.update(inputs());
    const rt = msg.runtime;
    const calls = onError.mock.calls.length;
    const owner = {};
    rt.setRenderError(owner, boom);
    rt.setRenderError({}, bang);
    expect(onError).toHaveBeenCalledTimes(calls);
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls + 1);
    expect(onError).toHaveBeenLastCalledWith([boomError, bangError]);

    rt.setRenderError(owner, { ...boom }); // the same failure again: nothing to re-report
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls + 1);

    rt.setRenderError(owner, null);
    await flush();
    expect(onError).toHaveBeenLastCalledWith([bangError]);
    msg.unmount();
  });

  // react-lang's boundary retries a failed element after the commit's effects. An element that
  // failed while streaming (a query reference is null until the commit registers the query) and
  // renders once the query is registered never reaches onError.
  describe("an element that failed while streaming", () => {
    const program = 'root = Stack([t])\nq = Query("load", {}, {n: 0})\nt = Text("n=" + q.n)';
    const nullMap = {
      component: "Text",
      error: new TypeError("Cannot read properties of null (reading 'map')"),
    };
    function start() {
      const lists: string[][] = [];
      const rt = create(
        { onError: (errors) => lists.push(errors.map((e) => e.code)) },
        { current: { load: () => new Promise(() => {}) } },
      );
      const owner = {};
      rt.render(program, true);
      rt.mount();
      rt.setRenderError(owner, nullMap); // ignored: streaming
      const reported = () => lists.some((list) => list.includes("render-error"));
      return { rt, owner, lists, reported };
    }

    it("is not reported when it fails before the commit registers its query and then renders", async () => {
      const { rt, owner, lists, reported } = start();
      rt.render(program, false); // the stream ends; the port retries the element in this render
      rt.setRenderError(owner, nullMap);
      rt.commit(); // registers the query
      await flush();
      rt.render(program, false); // the port renders again for the registered query
      rt.setRenderError(owner, null);
      rt.commit();
      await flush();
      expect(reported()).toBe(false);
      expect(lists.at(-1)).toEqual([]);
      rt.unmount();
    });

    it("is not reported when its retry fails after that commit and then renders", async () => {
      const { rt, owner, reported } = start();
      rt.render(program, false);
      rt.commit();
      rt.setRenderError(owner, nullMap); // a port whose boundary reports after the commit
      await flush();
      rt.render(program, false);
      rt.setRenderError(owner, null);
      rt.commit();
      await flush();
      expect(reported()).toBe(false);
      rt.unmount();
    });

    it("is reported when it still fails once the query is registered", async () => {
      const { rt, owner, lists } = start();
      rt.render(program, false);
      rt.setRenderError(owner, nullMap);
      rt.commit();
      await flush();
      expect(lists.at(-1)).toEqual([]);
      rt.render(program, false);
      rt.setRenderError(owner, nullMap);
      rt.commit();
      await flush();
      expect(lists.at(-1)).toEqual(["render-error"]);
      rt.unmount();
    });

    it("drops the element's earlier error when it fails while streaming", async () => {
      const lists: string[][] = [];
      const rt = create({ onError: (errors) => lists.push(errors.map((e) => e.code)) });
      const owner = {};
      rt.render(COUNTER, false);
      rt.mount();
      rt.setRenderError(owner, nullMap);
      await flush();
      expect(lists.at(-1)).toEqual(["render-error"]);
      rt.render(COUNTER, true);
      rt.commit();
      rt.setRenderError(owner, nullMap);
      rt.render(COUNTER + "\n", false);
      rt.setRenderError(owner, null);
      rt.commit();
      await flush();
      expect(lists.at(-1)).toEqual([]);
      rt.unmount();
    });

    it("is reported when it fails after a stream that registers nothing", async () => {
      const lists: string[][] = [];
      const rt = create({ onError: (errors) => lists.push(errors.map((e) => e.code)) });
      const owner = {};
      rt.render(COUNTER, true);
      rt.mount();
      rt.setRenderError(owner, nullMap);
      rt.render(COUNTER, false);
      rt.setRenderError(owner, nullMap);
      rt.commit();
      await flush();
      expect(lists.at(-1)).toEqual(["render-error"]);
      rt.unmount();
    });
  });

  it("an unmounted runtime reports nothing", async () => {
    const onError = vi.fn();
    const msg = createHeadlessRenderer({ onError });
    msg.update(inputs());
    const calls = onError.mock.calls.length;
    msg.unmount();
    msg.runtime.setRenderError({}, bang);
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls);
  });
});

describe("mount sees writes made before it subscribed", () => {
  it("notifies when the store changed between render and mount", () => {
    const rt = create();
    // No declarations, so mount's initState writes nothing: only a write seen at mount can notify.
    const { view } = rt.render('root = Stack([Text("static")])', false);
    view.setFieldValue("f", "Input", "x", "default"); // a child's default, before mount
    const notified = vi.fn();
    rt.subscribe(notified);
    rt.mount();
    expect(notified).toHaveBeenCalled();
    expect(view.getFieldValue("f", "x")).toBe("default");
    rt.unmount();
  });

  it("does not notify when nothing changed before mount", () => {
    const rt = create();
    rt.render('root = Stack([Text("static")])', false);
    const notified = vi.fn();
    rt.subscribe(notified);
    rt.mount();
    expect(notified).not.toHaveBeenCalled();
    rt.unmount();
  });
});

describe("provider identity", () => {
  const program = 'root = Stack([t])\nq = Query("load", {}, {n: 0})\nt = Text("n=" + q.n)';

  it("the same provider object keeps its results; a map updated in place is read at call time", async () => {
    const provider: Record<string, (a: Record<string, unknown>) => Promise<unknown>> = {
      load: vi.fn(async () => ({ n: 1 })),
    };
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program, toolProvider: provider }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=1"));
    const manager = msg.view()!.queryManager;
    provider.load = vi.fn(async () => ({ n: 5 }));
    msg.update(inputs({ response: program, toolProvider: provider }));
    expect(msg.view()!.queryManager).toBe(manager);
    manager.invalidate();
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=5"));
    msg.unmount();
  });

  it("an inline provider recreated on every update fetches once and keeps one query manager", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const calls = vi.fn();
      const msg = createHeadlessRenderer({});
      const provider = () => ({
        load: async () => {
          calls();
          return { n: 1 };
        },
      });
      msg.update(inputs({ response: program, toolProvider: provider() }));
      await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=1"));
      const manager = msg.view()!.queryManager;
      for (let i = 0; i < 5; i++) {
        msg.update(inputs({ response: program, toolProvider: provider() }));
        await new Promise((r) => setTimeout(r, 0));
      }
      await msg.settled();
      expect(msg.view()!.queryManager).toBe(manager);
      expect(calls).toHaveBeenCalledTimes(1);
      expect(warn).not.toHaveBeenCalled();
      msg.unmount();
    } finally {
      warn.mockRestore();
    }
  });

  it("a provider that becomes null and back gets a new query manager (as react-lang 1.2)", async () => {
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program, toolProvider: { load: async () => ({ n: 1 }) } }));
    const manager = msg.view()!.queryManager;
    msg.update(inputs({ response: program, toolProvider: null }));
    expect(msg.view()!.queryManager).not.toBe(manager);
    msg.unmount();
  });
});

describe("a $var-bound field", () => {
  const bound = z.any();
  markReactive(bound);
  const Choice = defineComponent({
    name: "Choice",
    props: z.object({ name: z.string(), value: bound }),
    description: "",
    component: null as any,
  });
  const lib = createLibrary({ root: "Choice", components: [Choice] });

  it.each([
    ['{value: "USD", label: "US Dollar"}', { value: "USD", label: "US Dollar" }],
    ["{value: true, other: false}", { value: true, other: false }],
  ])("reads a value with a `value` key as stored: %s", (literal, stored) => {
    const msg = createHeadlessRenderer({});
    const tree = msg.update({
      response: `$choice = ${literal}\nroot = Choice("c", $choice)`,
      isStreaming: false,
      library: lib,
    });
    const view = msg.view()!;
    const field = resolveStateField(
      "c",
      tree.root!.props.value,
      view.store,
      view.evaluationContext,
      () => undefined,
      () => {},
    );
    expect(field.isReactive).toBe(true);
    expect(field.value).toEqual(stored);
    msg.unmount();
  });
});

describe("a $var holding an object with a `value` key", () => {
  const program = [
    '$item = {value: 5, unit: "kg"}',
    'root = Stack([Text($item.value + $item.unit), Button("Set", @Set($item, {value: 7, unit: "lb"}))])',
  ].join("\n");

  it("keeps its other fields for expressions and getFieldValue", () => {
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program }));
    expect(child(msg.tree()!.root, 0).props.text).toBe("5kg");
    expect(msg.view()!.getFieldValue(undefined, "$item")).toEqual({ value: 5, unit: "kg" });
    msg.unmount();
  });

  it("still unwraps a $var a field stored as {value, componentType}", () => {
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program }));
    msg.view()!.setFieldValue(undefined, "Input", "$name", "a");
    expect(msg.view()!.getFieldValue(undefined, "$name")).toBe("a");
    msg.unmount();
  });

  it("reads whole a $var declared as an object holding only a value key", () => {
    const only = [
      "$only = {value: 5}",
      'root = Stack([Text("" + $only.value), Button("Set", @Set($only, {value: 7}))])',
    ].join("\n");
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: only }));
    expect(child(msg.tree()!.root, 0).props.text).toBe("5");
    expect(msg.view()!.getFieldValue(undefined, "$only")).toEqual({ value: 5 });
    msg.update(inputs({ response: only, initialState: { $only: { value: 9 } } }));
    expect(child(msg.tree()!.root, 0).props.text).toBe("9");
    msg.unmount();
  });

  it("still unwraps a restored wrapper on a $var declared as a list", () => {
    const msg = createHeadlessRenderer({});
    const list = '$tags = []\nroot = Stack([Text("" + @Count($tags))])';
    msg.update(inputs({ response: list, initialState: { $tags: { value: ["a"] } } }));
    expect(msg.view()!.getFieldValue(undefined, "$tags")).toEqual(["a"]);
    msg.unmount();
  });

  it("still unwraps a page-level form field", () => {
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: program, initialState: { city: { value: "Pune" } } }));
    expect(msg.view()!.getFieldValue(undefined, "city")).toBe("Pune");
    msg.unmount();
  });
});

describe("a field bound to an item of a $var", () => {
  const bound = z.any();
  markReactive(bound);
  const Choice = defineComponent({
    name: "Choice",
    props: z.object({ name: z.string(), value: bound }),
    description: "",
    component: null as any,
  });
  const Group = defineComponent({
    name: "Group",
    props: z.object({ children: z.array(z.union([Choice.ref, Text.ref])) }),
    description: "",
    component: null as any,
  });
  const lib = createLibrary({ root: "Group", components: [Group, Choice, Text] });

  function render(response: string) {
    const msg = createHeadlessRenderer({});
    msg.update({ response, isStreaming: false, library: lib });
    const field = (i: number) => {
      const view = msg.view()!;
      return resolveStateField(
        "f",
        child(msg.tree()!.root, i).props.value,
        view.store,
        view.evaluationContext,
        () => undefined,
        () => {},
      );
    };
    return { msg, field, state: (name: string) => msg.view()!.store.get(name) };
  }

  it("writes each list item on its own and re-renders readers", async () => {
    const { msg, field, state } = render(
      [
        '$names = ["", ""]',
        'root = Group([Choice("a", $names[0]), Choice("b", $names[1]), Text("n=" + $names[0] + "/" + $names[1])])',
      ].join("\n"),
    );
    expect(field(0).isReactive).toBe(true);
    field(0).setValue("Ann");
    field(1).setValue("Bo");
    expect(state("$names")).toEqual(["Ann", "Bo"]);
    await msg.settled();
    expect(field(0).value).toBe("Ann");
    expect(field(1).value).toBe("Bo");
    expect(child(msg.tree()!.root, 2).props.text).toBe("n=Ann/Bo");
    msg.unmount();
  });

  it("writes a nested field and keeps its siblings", () => {
    const { msg, field, state } = render(
      [
        '$form = {guest: {name: "", diet: "none"}}',
        'root = Group([Choice("a", $form.guest.name)])',
      ].join("\n"),
    );
    field(0).setValue("Ann");
    expect(state("$form")).toEqual({ guest: { name: "Ann", diet: "none" } });
    msg.unmount();
  });

  it("shows a value saved under the field's name until the item is set", () => {
    const { msg, state } = render('$names = ["", ""]\nroot = Group([Choice("a", $names[0])])');
    const saved: Record<string, unknown> = { first: "Ann" };
    const field = () => {
      const view = msg.view()!;
      return resolveStateField(
        "first",
        child(msg.tree()!.root, 0).props.value,
        view.store,
        view.evaluationContext,
        (name) => saved[name],
        (name, value) => (saved[name] = value),
      );
    };
    expect(field().value).toBe("Ann");
    field().setValue("");
    expect(state("$names")).toEqual(["", ""]);
    expect(field().value).toBe("");
    field().setValue("Bo");
    expect(field().value).toBe("Bo");
    msg.unmount();
  });

  describe("a value saved under the field's name before item bindings", () => {
    const tick = () => new Promise((resolve) => setTimeout(resolve));
    function withSaved(response: string, saved: Record<string, unknown>) {
      const msg = createHeadlessRenderer({});
      msg.update({ response, isStreaming: false, library: lib });
      const writes: string[] = [];
      const field = (i: number, name: string) => {
        const view = msg.view()!;
        return resolveStateField(
          name,
          child(msg.tree()!.root, i).props.value,
          view.store,
          view.evaluationContext,
          (key) => saved[key],
          (key, value) => {
            writes.push(key);
            saved[key] = value;
          },
        );
      };
      return { msg, field, writes, store: () => msg.view()!.store };
    }

    it("moves into the item once, then a reset wins", async () => {
      const saved: Record<string, unknown> = { Done: true };
      const { msg, field, store } = withSaved(
        '$items = [false]\nroot = Group([Choice("a", $items[0])])',
        saved,
      );
      expect(field(0, "Done").value).toBe(true);
      await tick();
      expect(store().get("$items")).toEqual([true]);
      expect(saved.Done).toBe(null);
      store().set("$items", [false]);
      expect(field(0, "Done").value).toBe(false);
      await tick();
      expect(store().get("$items")).toEqual([false]);
      msg.unmount();
    });

    it("leaves a plain field's live value under the same name alone", async () => {
      const saved: Record<string, unknown> = {};
      const { msg, field, writes, store } = withSaved(
        '$guest = {diet: "None"}\nroot = Group([Choice("a", $guest.diet)])',
        saved,
      );
      const plain = resolveStateField(
        "Diet",
        "",
        store(),
        msg.view()!.evaluationContext,
        (key) => saved[key],
        (key, value) => (saved[key] = value),
      );
      plain.setValue("Vegan");
      expect(field(0, "Diet").value).toBe("None");
      await tick();
      expect(store().get("$guest")).toEqual({ diet: "None" });
      expect(saved.Diet).toBe("Vegan");
      expect(writes).toEqual([]);
      msg.unmount();
    });

    it("wins over the item's declared value", async () => {
      const saved: Record<string, unknown> = { Diet: "Vegan" };
      const { msg, field, store } = withSaved(
        '$guest = {diet: "None"}\nroot = Group([Choice("a", $guest.diet)])',
        saved,
      );
      expect(field(0, "Diet").value).toBe("Vegan");
      await tick();
      expect(store().get("$guest")).toEqual({ diet: "Vegan" });
      expect(field(0, "Diet").value).toBe("Vegan");
      msg.unmount();
    });

    it("keeps every field's value when several share one list", async () => {
      const saved: Record<string, unknown> = { A: "Ann", B: "Bo" };
      const { msg, field, store } = withSaved(
        '$names = ["", ""]\nroot = Group([Choice("a", $names[0]), Choice("b", $names[1])])',
        saved,
      );
      field(0, "A");
      field(1, "B");
      await tick();
      expect(store().get("$names")).toEqual(["Ann", "Bo"]);
      field(0, "A").setValue("Cy");
      expect(store().get("$names")).toEqual(["Cy", "Bo"]);
      msg.unmount();
    });

    it("treats false and an empty string as real values once moved", async () => {
      const saved: Record<string, unknown> = { Done: true };
      const { msg, field, store } = withSaved(
        '$items = [true]\nroot = Group([Choice("a", $items[0])])',
        saved,
      );
      field(0, "Done").setValue(false);
      expect(store().get("$items")).toEqual([false]);
      expect(field(0, "Done").value).toBe(false);
      await tick();
      expect(store().get("$items")).toEqual([false]);
      msg.unmount();
    });

    it("writes nothing when nothing was saved or the list is not there yet", async () => {
      const none = withSaved('$items = [false]\nroot = Group([Choice("a", $items[0])])', {});
      expect(none.field(0, "Done").value).toBe(false);
      await tick();
      expect(none.writes).toEqual([]);
      expect(none.store().get("$items")).toEqual([false]);
      none.msg.unmount();
      const early = withSaved('root = Group([Choice("a", $items[0])])', { Done: true });
      expect(early.field(0, "Done").value).toBe(true);
      await tick();
      expect(early.writes).toEqual([]);
      expect(early.store().get("$items")).toBeNull();
      early.msg.unmount();
    });
  });

  it("follows an index held in another $var", async () => {
    const { msg, field, state } = render(
      ["$i = 1", '$names = ["a", "b"]', 'root = Group([Choice("a", $names[$i])])'].join("\n"),
    );
    expect(field(0).value).toBe("b");
    field(0).setValue("B");
    expect(state("$names")).toEqual(["a", "B"]);
    msg.unmount();
  });

  it.each([
    ["a plucked field of a list", '$items = [{n: "x"}]\nroot = Group([Choice("a", $items.n)])'],
    ["a negative index", '$names = ["x"]\nroot = Group([Choice("a", $names[-1])])'],
    ["a list that is not a $var", 'names = ["x"]\nroot = Group([Choice("a", names[0])])'],
    ["a __proto__ field", '$form = {}\nroot = Group([Choice("a", $form.__proto__)])'],
    ["a constructor key", '$form = {}\nroot = Group([Choice("a", $form["constructor"])])'],
    ["a prototype field", '$form = {}\nroot = Group([Choice("a", $form.prototype)])'],
  ])("stays a local field for %s", (_, response) => {
    const { msg, field } = render(response);
    expect(field(0).isReactive).toBe(false);
    msg.unmount();
  });
});

describe("state restored at mount", () => {
  it("restored form entries and declared defaults fire no onStateUpdate (react-lang's effect order)", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessRenderer({ onStateUpdate });
    msg.update(inputs({ initialState: { $count: 3, form: { f: { value: 1 } } } }));
    expect(onStateUpdate).not.toHaveBeenCalled();
    expect(msg.view()!.store.get("form")).toEqual({ f: { value: 1 } });
    msg.view()!.setFieldValue("form", "Input", "g", "x", false);
    expect(onStateUpdate).toHaveBeenCalledTimes(1);
    msg.unmount();
  });

  it("a new initialState on a mounted renderer fires no onStateUpdate", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessRenderer({ onStateUpdate });
    msg.update(inputs({ initialState: { $count: 3, form: { f: { value: 1 } } } }));
    // Restoring another saved state is not a user change either. It used to fire once, with
    // the new form entry next to the old $count.
    msg.update(inputs({ initialState: { $count: 7, form: { f: { value: 2 } } } }));
    expect(onStateUpdate).not.toHaveBeenCalled();
    expect(msg.view()!.store.getSnapshot()).toEqual({ $count: 7, form: { f: { value: 2 } } });
    msg.unmount();
  });
});

describe("server rendering", () => {
  it("reportOnServer delivers the parse result and the errors once, with no mount", () => {
    const onParseResult = vi.fn();
    const onError = vi.fn();
    const onStateUpdate = vi.fn();
    const rt = create({ onParseResult, onError, onStateUpdate });
    const { view } = rt.render('root = Stack([Nope("x")])', false);
    rt.reportOnServer();
    expect(onParseResult).toHaveBeenCalledTimes(1);
    expect(onParseResult).toHaveBeenCalledWith(rt.getParseResult());
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.lastCall?.[0].length).toBeGreaterThan(0);
    expect(onStateUpdate).not.toHaveBeenCalled();
    expect(view.store.getSnapshot()).toEqual({});
  });
});

describe("port helpers", () => {
  it("reactive marks the schema it returns", () => {
    const schema = z.string();
    expect(reactive(schema)).toBe(schema);
    expect(isReactiveSchema(schema)).toBe(true);
  });
});

describe("exported parameter types", () => {
  it("names the field validator's cell and a boundary's render failure", () => {
    let errors: FieldErrors = {};
    const cell: FieldErrorsCell = {
      get: () => errors,
      update: (next) => (errors = typeof next === "function" ? next(errors) : next),
    };
    const validator = createFieldValidator(cell);
    validator.validateField("name", "", [{ type: "required" }]);
    expect(validator.getFieldError("name")).toBeTruthy();

    const failure: RenderFailure = { component: "Chart", error: new Error("boom") };
    const rt = create();
    rt.render(COUNTER, false);
    rt.mount();
    rt.setRenderError({}, failure);
    rt.unmount();
  });
});

describe("retry", () => {
  const program = 'root = Stack([t])\nq = Query("load", {}, {n: 0})\nt = Text("n=" + q.n)';

  it("retry refetches the failed queries", async () => {
    let fail = true;
    const load = vi.fn(async () => {
      if (fail) throw new Error("down");
      return { n: 4 };
    });
    const msg = createHeadlessRenderer({ onError: () => {} });
    msg.update(inputs({ response: program, toolProvider: { load } }));
    await vi.waitFor(() => expect(msg.tree()!.queryErrors).toHaveLength(1));
    fail = false;
    msg.runtime.retry();
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=4"));
    expect(msg.tree()!.queryErrors).toEqual([]);
    expect(load).toHaveBeenCalledTimes(2);
    msg.unmount();
  });
});

describe("live getters", () => {
  const program = 'root = Stack([t])\nq = Query("load", {}, {n: 0})\nt = Text("n=" + q.n)';

  it("a provider switched to null and back gets a new manager in the same render, with no error", async () => {
    const onError = vi.fn();
    const load = vi.fn(async () => ({ n: 1 }));
    const msg = createHeadlessRenderer({ onError });
    msg.update(inputs({ response: program, toolProvider: { load } }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=1"));
    const first = msg.view()!.queryManager;
    msg.update(inputs({ response: program, toolProvider: null }));
    const none = msg.view()!.queryManager;
    expect(none).not.toBe(first);
    msg.update(inputs({ response: program, toolProvider: { load } }));
    expect(msg.view()!.queryManager).not.toBe(none);
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await msg.settled();
    const reported = onError.mock.calls.flatMap(([errors]) => errors as OpenUIError[]);
    expect(reported.filter((e) => /toolProvider is null/.test(e.message))).toEqual([]);
    msg.unmount();
  });

  it("an initialState echoed back from onStateUpdate keeps the view and the typed state", async () => {
    let initialState: Record<string, unknown> | undefined = { $count: 3 };
    const msg = createHeadlessRenderer({
      // The chat pattern: every state update comes back as a new initialState object.
      onStateUpdate: (state) => (initialState = { ...state }),
    });
    const update = () => msg.update(inputs({ initialState }));
    update();
    const view = msg.view()!;
    await view.triggerAction("Add", undefined, child(msg.tree()!.root, 1).props.action as never);
    await msg.settled();
    expect(initialState).toMatchObject({ $count: 4 });
    update();
    expect(msg.view()).toBe(view);
    expect(child(msg.tree()!.root, 0).props.text).toBe("Count: 4");
    msg.unmount();
  });

  it("an initialState with new content is applied again", () => {
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ initialState: { form: { f: { value: 1 } } } }));
    msg.update(inputs({ initialState: { form: { f: { value: 2 } } } }));
    expect(msg.view()!.store.get("form")).toEqual({ f: { value: 2 } });
    msg.unmount();
  });

  it("a new library starts a new runtime with a fresh store (the port re-creates it)", async () => {
    const msg = createHeadlessRenderer({});
    msg.update(inputs());
    const first = msg.runtime;
    await msg
      .view()!
      .triggerAction("Add", undefined, child(msg.tree()!.root, 1).props.action as never);
    await msg.settled();
    expect(child(msg.tree()!.root, 0).props.text).toBe("Count: 1");
    const next = createLibrary({ root: "Stack", components: [Stack, Text, Button] });
    msg.update(inputs({ library: next }));
    expect(msg.runtime).not.toBe(first);
    expect(child(msg.tree()!.root, 0).props.text).toBe("Count: 0");
    msg.unmount();
  });
});

describe("a port that commits later than a microtask after rendering (Vue's nextTick)", () => {
  it("a render error set before the commit never mixes with the previous frame's errors", async () => {
    const lists: string[][] = [];
    const rt = create({ onError: (errors) => lists.push(errors.map((e) => e.code)) });
    rt.render('root = Stack([Nope("x")])', false); // frame A: an unknown component
    rt.mount();
    expect(lists.at(-1)).not.toContain("render-error");
    expect(lists.at(-1)!.length).toBeGreaterThan(0);
    const aCodes = lists.at(-1)!;

    rt.render(COUNTER, false); // frame B: no errors of its own
    rt.setRenderError({}, { component: "Text", error: new Error("boom") });
    await new Promise<void>((r) => queueMicrotask(r)); // the re-report microtask runs first
    rt.commit(); // then the port commits B

    for (const list of lists) {
      const mixed = list.includes("render-error") && aCodes.some((code) => list.includes(code));
      expect(mixed).toBe(false);
    }
    expect(lists.at(-1)).toEqual(["render-error"]);
    rt.unmount();
  });
});

describe("a callback that throws inside mount", () => {
  it("still attaches the onStateUpdate listener and rethrows", () => {
    const onStateUpdate = vi.fn();
    const rt = create({
      onStateUpdate,
      onError: () => {
        throw new Error("onError failed");
      },
    });
    const { view } = rt.render('$count = 0\nroot = Stack([Nope("x")])', false);
    expect(() => rt.mount()).toThrow("onError failed");
    view.setFieldValue(undefined, undefined, "$count", 5, false);
    expect(onStateUpdate).toHaveBeenCalledTimes(1);
    rt.unmount();
  });
});

describe("mount before the first render", () => {
  const restored = { $count: 3, form: { f: { value: 1 } } };

  it.each(["render then mount", "mount then render"])(
    "restored state and declared defaults fire no onStateUpdate: %s",
    (order) => {
      const onStateUpdate = vi.fn();
      const rt = create({ onStateUpdate }, {}, restored);
      if (order === "render then mount") {
        rt.render(COUNTER, false);
        rt.mount();
      } else {
        rt.mount();
        rt.render(COUNTER, false);
        rt.commit();
      }
      expect(onStateUpdate).not.toHaveBeenCalled();
      expect(rt.render(COUNTER, false).view.store.get("form")).toEqual(restored.form);
      rt.render(COUNTER, false).view.setFieldValue("form", "Input", "g", "x", false);
      expect(onStateUpdate).toHaveBeenCalledTimes(1);
      rt.unmount();
    },
  );
});

describe("OpenUI Cloud bundles", () => {
  const program = [
    "root = Stack([a, b])",
    'q = Query("sales_total", {}, {n: 0})',
    'r = Query("plain", {}, {n: 0})',
    'a = Text("q=" + q.n)',
    'b = Text("r=" + r.n)',
  ].join("\n");
  const bundle = (code: string, end = true) =>
    `]]>openui:content\n${program}\n]]>openui:scripts {"count":1}\n${JSON.stringify([
      { name: "sales_total", code },
    ])}\n${end ? "]]>openui:end\n" : ""}`;

  it("a script revision change refetches the query that uses the script, not the others", async () => {
    const sales_total = vi.fn(async () => ({ n: 1 }));
    const plain = vi.fn(async () => ({ n: 2 }));
    const toolProvider = { sales_total, plain };
    const msg = createHeadlessRenderer({});
    msg.update(inputs({ response: bundle("async () => 1"), toolProvider }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 1).props.text).toBe("r=2"));
    expect(sales_total).toHaveBeenCalledTimes(1);
    msg.update(inputs({ response: bundle("async () => 2"), toolProvider }));
    await vi.waitFor(() => expect(sales_total).toHaveBeenCalledTimes(2));
    await msg.settled();
    expect(plain).toHaveBeenCalledTimes(1);
    msg.unmount();
  });

  it("isQueryLoading is true while a framed bundle with queries streams", () => {
    const msg = createHeadlessRenderer({});
    const toolProvider = { sales_total: async () => ({ n: 1 }), plain: async () => ({ n: 2 }) };
    const streaming = msg.update(
      inputs({ response: bundle("async () => 1", false), isStreaming: true, toolProvider }),
    );
    expect(streaming.isQueryLoading).toBe(true);
    // The same program unframed keeps its manager while streaming: nothing is loading.
    const bare = createHeadlessRenderer({});
    expect(
      bare.update(inputs({ response: program, isStreaming: true, toolProvider })).isQueryLoading,
    ).toBe(false);
    msg.unmount();
    bare.unmount();
  });

  it("triggerAction and retry() do nothing while the bundle is blocked", async () => {
    let fail = true;
    const sales_total = vi.fn(async () => {
      if (fail) throw new Error("down");
      return { n: 1 };
    });
    const plain = vi.fn(async () => ({ n: 2 }));
    const onAction = vi.fn();
    const msg = createHeadlessRenderer({ onAction, onError: () => {} });
    const toolProvider = { sales_total, plain };
    msg.update(inputs({ response: bundle("async () => 1"), toolProvider }));
    await vi.waitFor(() => expect(msg.tree()!.queryErrors).toHaveLength(1));
    fail = false;

    // The next turn streams a framed bundle into the same message.
    msg.update(
      inputs({ response: bundle("async () => 1", false), isStreaming: true, toolProvider }),
    );
    await msg.view()!.triggerAction("hi");
    msg.runtime.retry();
    await new Promise((r) => setTimeout(r, 0));
    expect(onAction).not.toHaveBeenCalled();
    expect(sales_total).toHaveBeenCalledTimes(1);

    // Once it completes, both work.
    msg.update(inputs({ response: bundle("async () => 1"), toolProvider }));
    await msg.view()!.triggerAction("hi");
    expect(onAction).toHaveBeenCalledTimes(1);
    msg.runtime.retry();
    await vi.waitFor(() => expect(sales_total).toHaveBeenCalledTimes(2));
    msg.unmount();
  });
});
