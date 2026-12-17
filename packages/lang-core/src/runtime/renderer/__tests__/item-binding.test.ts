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
