import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { defineFunction } from "../functions";
import { createLibrary, defineComponent } from "../library";
import { createParser, createStreamingParser } from "../parser";

const Dummy = null as any;

// thesysdev/openui#1590, #1634: an optional arg before a required one can't be left out.
describe("optional args before a required arg", () => {
  const Item = defineComponent({
    name: "Item",
    props: z.object({
      id: z.string().optional(),
      variant: z.enum(["a", "b"]).default("a"),
      tags: z.array(z.string()).optional(),
      title: z.string(),
      subtitle: z.string().optional(),
    }),
    description: "An item",
    component: Dummy,
  });
  const lib = createLibrary({ components: [Item], root: "Item" });

  it("print as `T | null`; args after the last required one keep `?`", () => {
    expect(lib.toSpec().components.Item.signature).toBe(
      'Item(id: string | null, variant: "a" | "b" | null, tags: string[] | null, title: string, subtitle?: string)',
    );
  });

  it("null skips them and their defaults apply", () => {
    const result = createParser(lib.toJSONSchema()).parse('root = Item(null, null, null, "Hi")');
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props).toMatchObject({ variant: "a", title: "Hi" });
  });

  it("leave signatures with required args first unchanged", () => {
    const Button = defineComponent({
      name: "Button",
      props: z.object({ label: z.string(), variant: z.string().optional() }),
      description: "A button",
      component: Dummy,
    });
    const spec = createLibrary({ components: [Button], root: "Button" }).toSpec();
    expect(spec.components.Button.signature).toBe("Button(label: string, variant?: string)");
  });

  it("apply to function params too", () => {
    const Default = defineFunction({
      name: "Default",
      description: "The value, or a fallback",
      params: z.object({ value: z.string().optional(), fallback: z.string() }),
      returns: z.string(),
      fn: ({ value, fallback }) => value ?? fallback,
    });
    const spec = createLibrary({ components: [Item], functions: [Default], root: "Item" }).toSpec();
    expect(spec.functions?.Default.signature).toBe(
      "Default(value: string | null, fallback: string) → string",
    );
  });
});

// The cases listed on #1634: OverviewCardItem(id?, top, bottom?).
describe("OverviewCardItem-shaped component", () => {
  const Card = defineComponent({
    name: "Card",
    props: z.object({ id: z.string().optional(), top: z.string(), bottom: z.string().optional() }),
    description: "A card",
    component: Dummy,
  });
  const lib = createLibrary({ components: [Card], root: "Card" });
  const schema = lib.toJSONSchema();

  it("the prompt asks for null for id and says to write null", () => {
    const prompt = lib.prompt();
    expect(prompt).toContain("Card(id: string | null, top: string, bottom?: string)");
    expect(prompt).toContain("To skip one that comes before a required argument, write null");
  });

  it("id-first and null-placeholder calls parse as before", () => {
    const parser = createParser(schema);
    expect(parser.parse('root = Card("c1", "Top", "Bottom")').root?.props).toMatchObject({
      id: "c1",
      top: "Top",
      bottom: "Bottom",
    });
    const withNull = parser.parse('root = Card(null, "Top")');
    expect(withNull.meta.errors).toEqual([]);
    expect(withNull.root?.props).toMatchObject({ top: "Top" });
  });

  it("leaving id out still fails: positions don't shift", () => {
    const result = createParser(schema).parse('root = Card("Top")');
    expect(result.meta.errors).toMatchObject([{ code: "missing-required", path: "/top" }]);
  });

  it("a streamed null-placeholder call ends the same as a batch parse", () => {
    const text = 'root = Card(null, "Top", "Bottom")';
    const stream = createStreamingParser(schema);
    for (let i = 1; i < text.length; i++) stream.set(text.slice(0, i));
    const streamed = stream.set(text, true);
    const batch = createParser(schema).parse(text);
    expect(streamed.meta.errors).toEqual([]);
    expect(streamed.root?.props).toEqual(batch.root?.props);
  });
});
