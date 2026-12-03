import { describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../../../library";
import { action } from "../../../parser/builtins";
import type { ElementNode, OpenUIError } from "../../../parser/types";
import { isReactiveSchema, markReactive } from "../../../reactive";
import { phasesOf } from "../../internal-react";
import {
  createFieldValidator,
  createMessageRuntime,
  reactive,
  renderErrorOf,
  rendersSame,
  type FieldErrors,
  type MessageInputs,
} from "../../runtime";
import { resolveStateField } from "../../state-field";
import { createHeadlessMessage } from "./headless";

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

const inputs = (over: Partial<MessageInputs> = {}): MessageInputs => ({
  response: COUNTER,
  isStreaming: false,
  library,
  ...over,
});

function child(root: ElementNode | null, i: number): ElementNode {
  return (root!.props.children as ElementNode[])[i]!;
}

describe("createMessageRuntime", () => {
  it("derive is pure and memoized on input identity", () => {
    const onStateUpdate = vi.fn();
    const rt = createMessageRuntime(() => ({ onStateUpdate }));
    const notified = vi.fn();
    rt.subscribe(notified);
    const props = inputs();
    const a = rt.derive(props);
    const b = rt.derive(props);
    expect(b).toBe(a);
    expect(a.store.getSnapshot()).toEqual({});
    expect(notified).not.toHaveBeenCalled();
    expect(onStateUpdate).not.toHaveBeenCalled();
    expect(rt.epoch()).toBe(0);
  });

  it("does nothing on commit before mount", () => {
    const onParseResult = vi.fn();
    const rt = createMessageRuntime(() => ({ onParseResult }));
    rt.commit(rt.derive(inputs()));
    expect(onParseResult).not.toHaveBeenCalled();
  });

  it("commit is keyed: a repeated commit delivers the parse result once", () => {
    const onParseResult = vi.fn();
    const rt = createMessageRuntime(() => ({ onParseResult }));
    const view = rt.derive(inputs());
    rt.mount(view);
    rt.commit(view);
    rt.commit(view);
    expect(onParseResult).toHaveBeenCalledTimes(1);
    expect(onParseResult.mock.calls[0]![0]).toBe(view.result);
  });

  it("reads callbacks live", () => {
    let calls = 0;
    let onParseResult = () => {};
    const rt = createMessageRuntime(() => ({ onParseResult }));
    rt.mount(rt.derive(inputs()));
    onParseResult = () => calls++;
    rt.commit(rt.derive(inputs({ response: COUNTER + "\n" })));
    expect(calls).toBe(1);
  });

  it("phasesOf only accepts runtimes it created", () => {
    expect(() => phasesOf({} as never)).toThrow(/not a runtime/);
    expect(phasesOf(createMessageRuntime(() => ({})))).toBeTypeOf("object");
  });

  it("ignores render errors while streaming and reports them after", () => {
    const onError = vi.fn();
    const rt = createMessageRuntime(() => ({ onError }));
    const error: OpenUIError = { source: "runtime", code: "render-error", message: "boom" };
    const streaming = rt.derive(inputs({ isStreaming: true }));
    rt.mount(streaming);
    rt.reportRenderError(error);
    const done = rt.derive(inputs({ isStreaming: false }));
    rt.commit(done);
    expect(onError).not.toHaveBeenCalledWith(expect.arrayContaining([error]));

    rt.reportRenderError(error, { owner: 1 });
    rt.commit(rt.derive(inputs({ response: COUNTER + "\n" })));
    expect(onError).toHaveBeenLastCalledWith(expect.arrayContaining([error]));
  });

  it("a remount with the same view registers mutations and queries again", async () => {
    const program = [
      "root = Stack([t])",
      'q = Query("load", {}, {n: 0})',
      'm = Mutation("save", {})',
      't = Text("n=" + q.n)',
    ].join("\n");
    const load = vi.fn(async () => ({ n: 1 }));
    const save = vi.fn(async () => ({ ok: true }));
    const rt = createMessageRuntime(() => ({}));
    const view = rt.derive(inputs({ response: program, toolProvider: { load, save } }));
    rt.mount(view);
    rt.unmount();
    rt.mount(view);
    expect(await view.queryManager.fireMutation("m", {})).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    view.queryManager.invalidate();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    rt.unmount();
  });
});

describe("createHeadlessMessage", () => {
  it("applies state defaults at mount without firing onStateUpdate", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessMessage({ onStateUpdate });
    const tree = msg.update(inputs());
    expect(child(tree.root, 0).props.text).toBe("Count: 0");
    expect(onStateUpdate).not.toHaveBeenCalled();
    msg.unmount();
  });

  it("runs an action through the view and re-renders after the store change", async () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessMessage({ onStateUpdate });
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
    const msg = createHeadlessMessage({});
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
    const msg = createHeadlessMessage({});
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
    const msg = createHeadlessMessage({ onParseResult });
    const tree = msg.update(inputs());
    msg.unmount();
    expect(msg.update(inputs({ response: COUNTER + "\n" }))).toBe(tree);
    expect(onParseResult).toHaveBeenCalledTimes(1);
  });
});

describe("applyDefault", () => {
  it("writes a default once and never while streaming", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessMessage({ onStateUpdate });
    const streaming = createHeadlessMessage({});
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
    const msg = createHeadlessMessage({});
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
    const msg = createHeadlessMessage({});
    msg.update(inputs({ response: program("constructor"), toolProvider: provider }));
    await vi.waitFor(() => expect(child(msg.tree()!.root, 0).props.text).toBe("n=3"));
    msg.unmount();
  });
});

describe("owned render errors re-report", () => {
  const boom: OpenUIError = { source: "runtime", code: "render-error", message: "boom" };
  const bang: OpenUIError = { source: "runtime", code: "render-error", message: "bang" };
  const flush = () => new Promise<void>((r) => queueMicrotask(r));

  it("an owned error added after the commit reaches onError", async () => {
    const onError = vi.fn();
    const msg = createHeadlessMessage({ onError });
    msg.update(inputs());
    const rt = msg.runtime;
    const calls = onError.mock.calls.length;
    const owner = {};
    rt.reportRenderError(boom, owner);
    rt.reportRenderError(bang, {});
    expect(onError).toHaveBeenCalledTimes(calls);
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls + 1);
    expect(onError).toHaveBeenLastCalledWith(expect.arrayContaining([boom, bang]));

    rt.reportRenderError(boom, owner); // same error, same owner: nothing to re-report
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls + 1);

    rt.clearRenderError(owner);
    await flush();
    expect(onError).toHaveBeenLastCalledWith([bang]);
    msg.unmount();
  });

  it("unowned errors and unmounted runtimes are unchanged", async () => {
    const onError = vi.fn();
    const msg = createHeadlessMessage({ onError });
    msg.update(inputs());
    const calls = onError.mock.calls.length;
    msg.runtime.reportRenderError(boom);
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls);
    msg.unmount();
    msg.runtime.reportRenderError(bang, {});
    await flush();
    expect(onError).toHaveBeenCalledTimes(calls);
  });
});

describe("mount sees writes made before it subscribed", () => {
  it("bumps the epoch when the store changed between evaluate and mount", () => {
    const rt = createMessageRuntime(() => ({}));
    // No declarations, so mount's initState writes nothing: only a write seen at mount can bump.
    const view = rt.derive(inputs({ response: 'root = Stack([Text("static")])' }));
    rt.evaluate(view);
    view.setFieldValue("f", "Input", "x", "default"); // a child's default, before mount
    const notified = vi.fn();
    rt.subscribe(notified);
    rt.mount(view);
    expect(notified).toHaveBeenCalled();
    expect(rt.epoch()).toBeGreaterThan(0);
    expect(view.getFieldValue("f", "x")).toBe("default");
    rt.unmount();
  });

  it("does not bump when nothing changed before mount", () => {
    const rt = createMessageRuntime(() => ({}));
    const view = rt.derive(inputs({ response: 'root = Stack([Text("static")])' }));
    rt.evaluate(view);
    const notified = vi.fn();
    rt.subscribe(notified);
    rt.mount(view);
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
    const msg = createHeadlessMessage({});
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
      const msg = createHeadlessMessage({});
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
    const msg = createHeadlessMessage({});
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
    const msg = createHeadlessMessage({});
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

describe("state restored at mount", () => {
  it("restored form entries and declared defaults fire no onStateUpdate (react-lang's effect order)", () => {
    const onStateUpdate = vi.fn();
    const msg = createHeadlessMessage({ onStateUpdate });
    msg.update(inputs({ initialState: { $count: 3, form: { f: { value: 1 } } } }));
    expect(onStateUpdate).not.toHaveBeenCalled();
    expect(msg.view()!.store.get("form")).toEqual({ f: { value: 1 } });
    msg.view()!.setFieldValue("form", "Input", "g", "x", false);
    expect(onStateUpdate).toHaveBeenCalledTimes(1);
    msg.unmount();
  });
});

describe("server rendering", () => {
  it("reportOnServer delivers the parse result and the errors once, with no mount", () => {
    const onParseResult = vi.fn();
    const onError = vi.fn();
    const onStateUpdate = vi.fn();
    const rt = createMessageRuntime(() => ({ onParseResult, onError, onStateUpdate }));
    const view = rt.derive(inputs({ response: 'root = Stack([Nope("x")])' }));
    rt.evaluate(view);
    rt.reportOnServer(view);
    expect(onParseResult).toHaveBeenCalledTimes(1);
    expect(onParseResult).toHaveBeenCalledWith(view.result);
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

  it("renderErrorOf builds the render-error for an Error and for any other thrown value", () => {
    expect(renderErrorOf("Chart", new Error("boom"))).toEqual({
      source: "runtime",
      code: "render-error",
      component: "Chart",
      message: "Component Chart render failed: boom",
    });
    expect(renderErrorOf("Chart", "bad").message).toBe("Component Chart render failed: bad");
  });
});
