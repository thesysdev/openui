import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../../../library";
import type { ElementNode } from "../../../parser/types";
import { markReactive } from "../../../reactive";
import { resolveStateField } from "../../state-field";
import { createHeadlessRenderer } from "./headless";

const bound = z.any();
markReactive(bound);
const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.any() }),
  description: "",
  component: null as any,
});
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

function child(root: ElementNode | null, i: number): ElementNode {
  return (root!.props.children as ElementNode[])[i]!;
}

function render(response: string) {
  const msg = createHeadlessRenderer({});
  msg.update({ response, isStreaming: false, library: lib });
  const field = (value: unknown) => {
    const view = msg.view()!;
    return resolveStateField(
      "f",
      value,
      view.store,
      view.evaluationContext,
      () => undefined,
      () => {},
    );
  };
  return {
    msg,
    field,
    root: () => msg.tree()!.root,
    state: (name: string) => msg.view()!.store.get(name),
  };
}

describe("an item binding's index", () => {
  it("follows an index held as a numeric string", () => {
    const { msg, field, root, state } = render(
      ['$i = "1"', '$names = ["a", "b"]', 'root = Group([Choice("a", $names[$i])])'].join("\n"),
    );
    field(child(root(), 0).props.value).setValue("B");
    expect(state("$names")).toEqual(["a", "B"]);
    msg.unmount();
  });

  it.each([
    ["a word", '"unknown"'],
    ["an empty string", '""'],
    ["a negative string", '"-1"'],
    ["a fraction", "0.5"],
    ["a boolean", "true"],
    ["null", "null"],
  ])("never writes the list for an index that is %s", (_, index) => {
    const { msg, field, root, state } = render(
      [`$i = ${index}`, '$names = ["One", "Two"]', 'root = Group([Choice("a", $names[$i])])'].join(
        "\n",
      ),
    );
    const f = field(child(root(), 0).props.value);
    expect(f.isReactive).toBe(false);
    f.setValue("Changed");
    expect(state("$names")).toEqual(["One", "Two"]);
    msg.unmount();
  });
});

describe("an item binding nested in an expression", () => {
  const Row = defineComponent({
    name: "Row",
    props: z.object({ children: z.array(z.union([Choice.ref, Text.ref])) }),
    description: "",
    component: null as any,
  });
  const Page = defineComponent({
    name: "Page",
    props: z.object({ children: z.array(z.union([Row.ref, Choice.ref, Text.ref])) }),
    description: "",
    component: null as any,
  });
  const nested = createLibrary({ root: "Page", components: [Page, Row, Choice, Text] });

  function show(response: string) {
    const msg = createHeadlessRenderer({});
    msg.update({ response, isStreaming: false, library: nested });
    const view = () => msg.view()!;
    const bind = (value: unknown) =>
      resolveStateField(
        "f",
        value,
        view().store,
        view().evaluationContext,
        () => undefined,
        () => {},
      );
    return {
      msg,
      bind,
      root: () => msg.tree()!.root,
      state: (name: string) => view().store.get(name),
    };
  }

  it("binds a field inside a Row in @Each", () => {
    const { msg, bind, root, state } = show(
      [
        '$items = [{name: "Milk", done: false}, {name: "Eggs", done: false}]',
        'root = Page(@Each([0, 1], "i", Row([Choice("a", $items[i].done), Text($items[i].name)])))',
      ].join("\n"),
    );
    const field = bind(child(child(root(), 1), 0).props.value);
    expect(field.isReactive).toBe(true);
    field.setValue(true);
    expect(state("$items")).toEqual([
      { name: "Milk", done: false },
      { name: "Eggs", done: true },
    ]);
    msg.unmount();
  });

  it.each([
    ["a ternary", '$step == 0 ? Choice("a", $form.name) : Text("Hi " + $form.name)'],
    ["&&", '$step == 0 && Choice("a", $form.name)'],
    ["||", '$step == 1 || Choice("a", $form.name)'],
  ])("binds a field chosen by %s", (_, expr) => {
    const { msg, bind, root, state } = show(
      ["$step = 0", '$form = {name: "", city: "Oslo"}', `root = Page([${expr}])`].join("\n"),
    );
    const field = bind(child(root(), 0).props.value);
    expect(field.isReactive).toBe(true);
    field.setValue("Ann");
    expect(state("$form")).toEqual({ name: "Ann", city: "Oslo" });
    msg.unmount();
  });
});

describe("a field named after the $var it binds an item of", () => {
  it.each([
    ["named like the $var", "$f"],
    ["named otherwise but read back as the $var", "Region"],
  ])("never treats the $var's own entry as an old value (%s)", async (_, name) => {
    const msg = createHeadlessRenderer({});
    msg.update({
      response: '$f = {region: "eu", plan: "pro"}\nroot = Group([Choice("a", $f.region)])',
      isStreaming: false,
      library: lib,
    });
    const view = msg.view()!;
    const sets: unknown[] = [];
    const field = resolveStateField(
      name,
      child(msg.tree()!.root, 0).props.value,
      view.store,
      view.evaluationContext,
      () => view.store.get("$f"),
      (_, v) => sets.push(v),
    );
    expect(field.value).toBe("eu");
    await Promise.resolve();
    expect(view.store.get("$f")).toEqual({ region: "eu", plan: "pro" });
    field.setValue("us");
    expect(view.store.get("$f")).toEqual({ region: "us", plan: "pro" });
    expect(sets).toEqual([]);
    msg.unmount();
  });
});
