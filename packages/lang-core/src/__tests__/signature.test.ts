import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { defineFunction } from "../functions";
import { createLibrary, defineComponent } from "../library";
import { createParser } from "../parser";
import { enrichErrors } from "../parser/enrich-errors";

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

describe("prompt and error hints for optional args before a required arg", () => {
  const Pic = defineComponent({
    name: "Pic",
    props: z.object({
      src: z.string(),
      alt: z.string().optional(),
      title: z.string(),
      bold: z.boolean().default(false),
    }),
    description: "A picture",
    component: Dummy,
  });
  const lib = createLibrary({ components: [Pic], root: "Pic", allowOptionalFirst: ["Pic"] });

  it("the prompt says to write null for a `| null` arg", () => {
    expect(lib.prompt()).toContain("To skip one that comes before a required argument, write null");
  });

  it("the error hint shows |null and stars only props without a default", () => {
    const result = createParser(lib.toJSONSchema()).parse('root = Pic("a.png", "Title")');
    expect(result.meta.errors[0]?.message).toContain(
      "signature: Pic(src*: string, alt: string|null, title*: string, bold: boolean)",
    );
    const [hinted] = enrichErrors(result.meta.errors, lib.toJSONSchema(), ["Pic"]);
    expect(hinted?.hint).toBe("Signature: Pic(src*, alt|null, title*, bold) — * marks required");
  });
});
