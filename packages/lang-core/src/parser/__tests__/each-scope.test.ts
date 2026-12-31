import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../../library";
import { evaluateElementProps } from "../../runtime/evaluate-tree";
import { createParser } from "../parser";
import type { OpenUIError } from "../types";

const Stack = defineComponent({
  name: "Stack",
  props: z.object({ children: z.array(z.any()) }),
  description: "Stacks children",
  component: null,
});

const Text = defineComponent({
  name: "Text",
  props: z.object({ value: z.any() }),
  description: "Displays text",
  component: null,
});

const lib = createLibrary({ root: "Stack", components: [Stack, Text] });
const schema = lib.toJSONSchema();

function parseAndEval(source: string) {
  const parsed = createParser(schema, "Stack").parse(source);
  const errors: OpenUIError[] = [];
  const ctx = {
    getState: () => undefined,
    resolveRef: () => undefined,
  };
  const root = parsed.root
    ? evaluateElementProps(parsed.root, { ctx, library: lib, store: null, errors })
    : null;
  return { root, meta: parsed.meta, evalErrors: errors };
}

describe("@Each collection scope", () => {
  it("resolves the list statement when the loop variable has the same name", () => {
    const { root, meta, evalErrors } = parseAndEval(
      [
        'root = Stack(@Each(items, "items", Text(items.name)))',
        'items = [{name: "a", price: 2}, {name: "b", price: 3}]',
      ].join("\n"),
    );

    expect(meta.errors).toEqual([]);
    expect(meta.unresolved).toEqual([]);
    expect(evalErrors).toEqual([]);
    expect(root?.props["children"]).toEqual([
      expect.objectContaining({ typeName: "Text", props: { value: "a" } }),
      expect.objectContaining({ typeName: "Text", props: { value: "b" } }),
    ]);
  });

  it("evaluates @Sum over @Each when the loop variable shadows the list statement name", () => {
    const { root, meta, evalErrors } = parseAndEval(
      [
        'root = Stack([Text(@Sum(@Each(items, "items", items.price)))])',
        'items = [{name: "a", price: 2}, {name: "b", price: 3}]',
      ].join("\n"),
    );

    expect(meta.errors).toEqual([]);
    expect(evalErrors).toEqual([]);
    expect(root?.props["children"]).toEqual([
      expect.objectContaining({ typeName: "Text", props: { value: 5 } }),
    ]);
  });

  it("resolves a shadowed list statement inside a nested @Each", () => {
    const { root, meta, evalErrors } = parseAndEval(
      [
        'root = Stack(@Each(groups, "group", Stack(@Each(items, "items", Text(group.prefix + items.name)))))',
        'groups = [{prefix: "p:"}]',
        'items = [{name: "x"}, {name: "y"}]',
      ].join("\n"),
    );

    expect(meta.errors).toEqual([]);
    expect(evalErrors).toEqual([]);
    const outerChildren = root?.props["children"] as Array<{ props: { children: unknown[] } }>;
    expect(outerChildren).toHaveLength(1);
    expect(outerChildren[0]?.props["children"]).toEqual([
      expect.objectContaining({ typeName: "Text", props: { value: "p:x" } }),
      expect.objectContaining({ typeName: "Text", props: { value: "p:y" } }),
    ]);
  });
});
