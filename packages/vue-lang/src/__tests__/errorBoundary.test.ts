// react-lang Renderer.tsx ElementErrorBoundary: per-element error boundary, and render errors in onError.
import type { OpenUIError } from "@openuidev/lang-core";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  defineComponent as defineVueComponent,
  h,
  onErrorCaptured,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from "vue";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library.js";
import { Renderer } from "../Renderer.js";
import { defineRenderer, Field, Stack, Text } from "./fixtures.js";

// Throws for the text "boom", while `failing` is set (except for the text "new"), or after a
// click while `broken` is set
const failing = ref(false);
const broken = ref(false);
const Fragile = defineComponent({
  name: "Fragile",
  props: z.object({ text: z.string() }),
  description: "fragile",
  component: defineRenderer<{ text: string }>((p) => {
    const clicked = ref(false);
    return () => {
      if (p.props.text === "boom") throw new Error("bad text");
      if (failing.value && p.props.text !== "new") throw new Error("bad state");
      if (clicked.value && broken.value) throw new Error("bad state");
      return h("b", { onClick: () => (clicked.value = true) }, p.props.text);
    };
  }),
});
const library = createLibrary({ root: "Stack", components: [Stack, Text, Field, Fragile] });

beforeEach(() => {
  failing.value = false;
  broken.value = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

function view(response: string, isStreaming: boolean, toolProvider = {}) {
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: { library, response, isStreaming, toolProvider, onError: (e) => errors.push(e) },
  });
  const codes = () => (errors.at(-1) ?? []).map((e) => e.code);
  return { wrapper, errors, codes };
}

it("keeps the last good element, and recovers when the element changes", async () => {
  const { wrapper } = view('root = Stack([Fragile("ok"), Text("sibling")])', true);
  expect(wrapper.find("b").text()).toBe("ok");
  await wrapper.setProps({ response: 'root = Stack([Fragile("boom"), Text("sibling")])' });
  await flushPromises();
  expect(wrapper.find("b").text()).toBe("ok");
  expect(wrapper.find(".text").text()).toBe("sibling");
  await wrapper.setProps({ response: 'root = Stack([Fragile("fine"), Text("sibling")])' });
  expect(wrapper.find("b").text()).toBe("fine");
});

it("reports render-error when not streaming, including on first mount", async () => {
  const done = view('root = Stack([Fragile("boom")])', false);
  await flushPromises();
  expect(done.errors.at(-1)).toEqual([
    {
      source: "runtime",
      code: "render-error",
      component: "Fragile",
      message: "Component Fragile render failed: bad text",
    },
  ]);
});

it("retries an element that failed while streaming, and reports it once the stream ends", async () => {
  const { wrapper, errors, codes } = view('root = Stack([Fragile("boom")])', true);
  await flushPromises();
  expect(errors.flat()).toEqual([]);
  await wrapper.setProps({ isStreaming: false });
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
});

it("reports an element failing on its own update, and keeps it until the element renders again", async () => {
  const { wrapper, errors, codes } = view(
    '$q = ""\nroot = Stack([Fragile("ok"), Field("q", $q)])',
    false,
  );
  await flushPromises();
  failing.value = true;
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
  const failedAt = errors.length;
  // An unrelated state change retries it; still failing, so no onError([])
  await wrapper.find("input").setValue("a");
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
  expect(errors.slice(failedAt - 1).every((e) => e.length > 0)).toBe(true);
  // Fixed: the next retry renders it and clears the error
  failing.value = false;
  await wrapper.find("input").setValue("ab");
  await flushPromises();
  expect(codes()).toEqual([]);
  expect(wrapper.find("b").text()).toBe("ok");
});

it("remounts an element whose own update threw, so it shows again", async () => {
  broken.value = true;
  const { wrapper, codes } = view('root = Stack([Fragile("ok")])', false);
  await flushPromises();
  // Only the clicked instance throws; the remounted one starts unclicked
  await wrapper.find("b").trigger("click");
  await flushPromises();
  expect(wrapper.find("b").text()).toBe("ok");
  expect(codes()).toEqual(["render-error"]);
});

it("clears a remounted element's error at the next change, as react-lang drops it", async () => {
  broken.value = true;
  const { wrapper, codes } = view(
    '$q = ""\nroot = Stack([Stack([Fragile("ok")]), Field("q", $q)])',
    false,
  );
  await flushPromises();
  await wrapper.find("b").trigger("click");
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
  // A store change: the recovered element's error is gone
  await wrapper.find("input").setValue("a");
  await flushPromises();
  expect(wrapper.find("b").text()).toBe("ok");
  expect(codes()).toEqual([]);
  // And stays gone after a later stream
  await wrapper.setProps({ isStreaming: true });
  await flushPromises();
  await wrapper.setProps({ isStreaming: false });
  await flushPromises();
  expect(codes()).toEqual([]);
});

it("retries a failed element when query results arrive", async () => {
  let resolve: (value: unknown) => void = () => {};
  const load = () => new Promise((r) => (resolve = r));
  const { wrapper, errors, codes } = view(
    'd = Query("load", {}, {n: 0})\nroot = Stack([Fragile("ok"), Text("n=" + d.n)])',
    false,
    { load },
  );
  await flushPromises();
  failing.value = true;
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
  const failedAt = errors.length;
  // Fixed, but nothing has retried it yet
  failing.value = false;
  await flushPromises();
  expect(errors.slice(failedAt - 1).every((e) => e.length > 0)).toBe(true);
  resolve({ n: 1 });
  await flushPromises();
  expect(codes()).toEqual([]);
  expect(wrapper.find("b").text()).toBe("ok");
  expect(wrapper.find(".text").text()).toBe("n=1");
});

it("renders a new element after an element failed on its own update", async () => {
  const { wrapper, errors, codes } = view('root = Stack([Fragile("ok")])', false);
  await flushPromises();
  failing.value = true;
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
  const failedAt = errors.length;
  await wrapper.setProps({ response: 'root = Stack([Fragile("new")])' });
  await flushPromises();
  expect(wrapper.find("b").text()).toBe("new");
  expect(codes()).toEqual([]);
  expect(errors.slice(failedAt - 1, -1).every((e) => e.length > 0)).toBe(true);
});

it("catches an error thrown in a component's onMounted and hides the element", async () => {
  const Mounting = defineComponent({
    name: "Mounting",
    props: z.object({ text: z.string() }),
    description: "throws when mounted",
    component: defineRenderer<{ text: string }>((p) => {
      onMounted(() => {
        throw new Error("mounted failed");
      });
      return () => h("i", p.props.text);
    }),
  });
  const errorHandler = vi.fn();
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Text, Mounting] }),
      response: 'root = Stack([Mounting("broken"), Text("sibling")])',
      isStreaming: false,
    },
    global: { config: { errorHandler } },
  });
  await flushPromises();
  expect(errorHandler).not.toHaveBeenCalled();
  expect(wrapper.find("i").exists()).toBe(false);
  expect(wrapper.text()).toContain("sibling");
});

it("leaves an error from an event handler to the app, as React boundaries do", async () => {
  const Clicky = defineComponent({
    name: "Clicky",
    props: z.object({ text: z.string() }),
    description: "throws when clicked",
    component: defineRenderer<{ text: string }>(
      (p) => () =>
        h(
          "button",
          {
            onClick: () => {
              throw new Error("click failed");
            },
          },
          p.props.text,
        ),
    ),
  });
  const errorHandler = vi.fn();
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Text, Clicky] }),
      // Nested, so the boundaries around it pass it on too
      response: 'root = Stack([Stack([Clicky("go")]), Text("sibling")])',
      isStreaming: false,
      onError: (e: OpenUIError[]) => errors.push(e),
    },
    global: { config: { errorHandler } },
  });
  await flushPromises();
  await wrapper.find("button").trigger("click");
  await flushPromises();
  expect(errorHandler).toHaveBeenCalledTimes(1);
  expect(errorHandler.mock.calls[0]![0]).toEqual(new Error("click failed"));
  expect(errors.flat().map((e) => e.code)).not.toContain("render-error");
  // Nothing re-rendered: the element and its sibling are untouched
  expect(wrapper.find("button").text()).toBe("go");
  expect(wrapper.find(".text").text()).toBe("sibling");
});

it("reports the same error value each time an element's render throws it", async () => {
  // One error value, thrown first by an event handler (passed on to the app), then by renders
  const same = new Error("same");
  const throwing = ref(false);
  const Same = defineComponent({
    name: "Same",
    props: z.object({ text: z.string() }),
    description: "throws one error value",
    component: defineRenderer<{ text: string }>((p) => () => {
      if (throwing.value) throw same;
      return h(
        "button",
        {
          onClick: () => {
            throw same;
          },
        },
        p.props.text,
      );
    }),
  });
  const errorHandler = vi.fn();
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Text, Same] }),
      response: 'root = Stack([Stack([Same("go")])])',
      isStreaming: false,
      onError: (e: OpenUIError[]) => errors.push(e),
    },
    global: { config: { errorHandler } },
  });
  await flushPromises();
  await wrapper.find("button").trigger("click");
  await flushPromises();
  expect(errorHandler).toHaveBeenCalledTimes(1);
  const renderErrors = () => (errors.at(-1) ?? []).map((e) => e.code);

  throwing.value = true;
  await flushPromises();
  expect(renderErrors()).toEqual(["render-error"]);
  throwing.value = false;
  await wrapper.setProps({ response: 'root = Stack([Stack([Same("again")])])' });
  await flushPromises();
  expect(renderErrors()).toEqual([]);
  throwing.value = true;
  await wrapper.setProps({ response: 'root = Stack([Stack([Same("third")])])' });
  await flushPromises();
  expect(renderErrors()).toEqual(["render-error"]);
  expect(errorHandler).toHaveBeenCalledTimes(1);
});

it("reports a render error after a component between boundaries swallowed the same value from a handler", async () => {
  // A library component that stops errors from its children, so the event handler's error
  // never reaches the Renderer
  const Guard = defineComponent({
    name: "Guard",
    props: z.object({ children: z.array(z.any()) }),
    description: "stops child errors",
    component: defineRenderer<{ children: unknown[] }>((p) => {
      onErrorCaptured(() => false);
      return () => h("section", [p.renderNode(p.props.children)]);
    }),
  });
  const same = new Error("same");
  const throwing = ref(false);
  const Same = defineComponent({
    name: "Same",
    props: z.object({ text: z.string() }),
    description: "throws one error value",
    component: defineRenderer<{ text: string }>((p) => () => {
      if (throwing.value) throw same;
      return h(
        "button",
        {
          onClick: () => {
            throw same;
          },
        },
        p.props.text,
      );
    }),
  });
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Guard, Same] }),
      response: 'root = Stack([Guard([Same("go")])])',
      isStreaming: false,
      onError: (e: OpenUIError[]) => errors.push(e),
    },
  });
  await flushPromises();
  await wrapper.find("button").trigger("click");
  await flushPromises();
  throwing.value = true;
  await flushPromises();
  expect((errors.at(-1) ?? []).map((e) => e.code)).toEqual(["render-error"]);
});

it("leaves an error from a watcher run by state outside the element's props to the app", async () => {
  const trigger = ref(0);
  const Watching = defineComponent({
    name: "Watching",
    props: z.object({ text: z.string() }),
    description: "throws when trigger changes",
    component: defineRenderer<{ text: string }>((p) => {
      watch(trigger, () => {
        throw new Error("watch failed");
      });
      return () => h("i", p.props.text);
    }),
  });
  const errorHandler = vi.fn();
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Text, Watching] }),
      response: 'root = Stack([Watching("w")])',
      isStreaming: false,
      onError: (e: OpenUIError[]) => errors.push(e),
    },
    global: { config: { errorHandler } },
  });
  await flushPromises();
  trigger.value++;
  await flushPromises();
  expect(errorHandler).toHaveBeenCalledTimes(1);
  expect(errors.flat().map((e) => e.code)).not.toContain("render-error");
  expect(wrapper.find("i").text()).toBe("w");
});

it("reports a watcher that throws when the element's props change, keeping the last render", async () => {
  const Watching = defineComponent({
    name: "Watching",
    props: z.object({ text: z.string() }),
    description: "throws when its text becomes bad",
    component: defineRenderer<{ text: string }>((p) => {
      watch(
        () => p.props.text,
        (text) => {
          if (text === "bad") throw new Error("watch failed");
        },
      );
      return () => h("i", p.props.text);
    }),
  });
  const errorHandler = vi.fn();
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Text, Watching] }),
      response: 'root = Stack([Watching("ok"), Text("sibling")])',
      isStreaming: false,
      onError: (e: OpenUIError[]) => errors.push(e),
    },
    global: { config: { errorHandler } },
  });
  await flushPromises();
  await wrapper.setProps({ response: 'root = Stack([Watching("bad"), Text("sibling")])' });
  await flushPromises();
  expect(errorHandler).not.toHaveBeenCalled();
  expect(errors.at(-1)?.map((e) => e.code)).toEqual(["render-error"]);
  expect(wrapper.find("i").text()).toBe("ok");
  expect(wrapper.find(".text").text()).toBe("sibling");
});

it("leaves a nested element's error to that element's boundary", async () => {
  const { codes, errors } = view(
    'root = Stack([Stack([Fragile("boom")]), Text("sibling")])',
    false,
  );
  await flushPromises();
  expect(codes()).toEqual(["render-error"]);
  expect(errors.at(-1)?.[0]?.component).toBe("Fragile");
});

// react-lang retries a failed element after the commit registers its queries: a chart that read
// its query's result as null while streaming and renders once the query is registered never
// reaches onError.
const Rows = defineComponent({
  name: "Rows",
  props: z.object({ rows: z.any() }),
  description: "rows",
  component: defineRenderer<{ rows: number[] }>(
    (p) => () => h("i", p.props.rows.map(String).join(",")),
  ),
});
const rowsLibrary = createLibrary({ root: "Stack", components: [Stack, Rows] });
const rowsProgram = (field: string) =>
  `root = Stack([Rows(q.${field})])\nq = Query("load", {}, {rows: []})`;
function rowsView(field: string, load: () => Promise<unknown>) {
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: rowsLibrary,
      response: rowsProgram(field),
      isStreaming: true,
      toolProvider: { load },
      onError: (e) => errors.push(e),
    },
  });
  return { wrapper, errors };
}

it("reports nothing for an element reading a query result that fails only until the query registers", async () => {
  let resolve!: (value: unknown) => void;
  const { wrapper, errors } = rowsView("rows", () => new Promise((r) => (resolve = r)));
  await flushPromises();
  await wrapper.setProps({ isStreaming: false });
  await flushPromises();
  resolve({ rows: [1, 2] });
  await flushPromises();
  expect(wrapper.find("i").text()).toBe("1,2");
  expect(errors.flat().map((e) => e.code)).not.toContain("render-error");
  expect(errors.at(-1)).toEqual([]);
});

it("reports an element reading a query result that still fails once the query registered", async () => {
  const { wrapper, errors } = rowsView("missing", () => new Promise(() => {}));
  await flushPromises();
  await wrapper.setProps({ isStreaming: false });
  await flushPromises();
  expect((errors.at(-1) ?? []).map((e) => e.code)).toEqual(["render-error"]);
});

describe("a component that throws while it is unmounted", () => {
  const Leaving = defineComponent({
    name: "Leaving",
    props: z.object({}),
    description: "throws from onUnmounted",
    component: defineRenderer<Record<string, never>>(() => {
      onUnmounted(() => {
        throw new Error("unmount boom");
      });
      return () => h("button", "leaving");
    }),
  });
  const lib = createLibrary({ root: "Stack", components: [Stack, Text, Leaving] });
  function leavingView(response: string) {
    const errors: OpenUIError[][] = [];
    const wrapper = mount(Renderer, {
      props: { library: lib, response, isStreaming: false, onError: (e) => errors.push(e) },
    });
    const reported = () => (errors.at(-1) ?? []).map((e) => [e.code, e.component]);
    return { wrapper, reported };
  }

  it("is replaced: the new element shows, the error names it, and the next change clears it", async () => {
    const { wrapper, reported } = leavingView("root = Stack([Leaving()])");
    await flushPromises();
    await wrapper.setProps({ response: 'root = Stack([Text("final")])' });
    await flushPromises();
    expect(wrapper.text()).toBe("final");
    expect(reported()).toEqual([["render-error", "Leaving"]]);
    await wrapper.setProps({ response: 'root = Stack([Text("final"), Text("more")])' });
    await flushPromises();
    expect(wrapper.text()).toBe("finalmore");
    expect(reported()).toEqual([]);
  });

  it("is the root and is replaced: the new root shows", async () => {
    const { wrapper, reported } = leavingView("root = Leaving()");
    await flushPromises();
    await wrapper.setProps({ response: 'root = Text("final")' });
    await flushPromises();
    expect(wrapper.text()).toBe("final");
    expect(reported()).toEqual([["render-error", "Leaving"]]);
  });

  it("is removed: the rest shows and the error names it", async () => {
    const { wrapper, reported } = leavingView('root = Stack([Text("a"), Leaving()])');
    await flushPromises();
    await wrapper.setProps({ response: 'root = Stack([Text("a")])' });
    await flushPromises();
    expect(wrapper.text()).toBe("a");
    expect(reported()).toEqual([["render-error", "Leaving"]]);
  });
});

it("catches a plain Vue child that throws re-rendering itself, and remounts the last good element", async () => {
  const Counter = defineVueComponent({
    setup() {
      const n = ref(0);
      return () => {
        if (n.value > 0) throw new Error("child boom");
        return h("button", { onClick: () => n.value++ }, `count ${n.value}`);
      };
    },
  });
  const Card = defineComponent({
    name: "Card",
    props: z.object({ title: z.string() }),
    description: "card",
    component: defineRenderer<{ title: string }>(
      (p) => () => h("div", [p.props.title, h(Counter)]),
    ),
  });
  const errorHandler = vi.fn();
  const errors: OpenUIError[][] = [];
  const wrapper = mount(Renderer, {
    props: {
      library: createLibrary({ root: "Stack", components: [Stack, Text, Card] }),
      response: 'root = Stack([Card("T"), Text("sibling")])',
      isStreaming: false,
      onError: (e) => errors.push(e),
    },
    global: { config: { errorHandler } },
  });
  await flushPromises();
  await wrapper.find("button").trigger("click");
  await flushPromises();
  expect(errorHandler).not.toHaveBeenCalled();
  expect(wrapper.text()).toBe("Tcount 0sibling");
  expect((errors.at(-1) ?? []).map((e) => [e.code, e.component])).toEqual([
    ["render-error", "Card"],
  ]);
  await wrapper.setProps({ response: 'root = Stack([Card("T2"), Text("sibling2")])' });
  await flushPromises();
  expect(wrapper.text()).toBe("T2count 0sibling2");
  expect(errors.at(-1)).toEqual([]);
});
