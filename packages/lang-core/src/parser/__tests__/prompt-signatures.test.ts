import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import {
  createLibrary,
  defineAction,
  defineComponent,
  defineFunction,
  tagSchemaId,
} from "../../library";
import { markReactive } from "../../reactive";
import { action, steps } from "../builtins";
import { createParser } from "../parser";
import { generateSystemPrompt } from "../prompt";

// One library that uses every construct a signature prints.
const color = z.string();
tagSchemaId(color, "Color");
const format = z.union([
  z.enum(["number", "currency"]),
  z.object({ type: z.enum(["number", "currency"]), currency: z.string().optional() }),
]);
tagSchemaId(format, "Format");
const rules = z.object({ required: z.boolean().optional(), min: z.number().optional() });
tagSchemaId(rules, "Rules");
const bound = z.string();
markReactive(bound);

const Stat = defineComponent({
  name: "Stat",
  description: "A number, with change vs previous",
  props: z.object({
    value: z.number().nullable(),
    format: format.optional(),
    previous: z.number().nullable().optional(),
    color: color.optional(),
  }),
  component: null,
});
const Chips = defineComponent({
  description: "",
  name: "Chips",
  props: z.object({
    name: z.string(),
    type: z.enum(["single", "multiple"]).default("multiple"),
    items: z.array(z.string()).default([]),
    rules: rules.optional(),
    weights: z.record(z.string(), z.number()).optional(),
  }),
  component: null,
});
const Series = defineComponent({
  description: "",
  name: "Series",
  props: z.object({
    values: z.array(z.number().nullable()),
    height: z.union([z.literal(240), z.literal(320)]).optional(),
    entries: z
      .array(z.object({ key: z.string(), kind: z.enum(["a", "b"]).default("a") }))
      .optional(),
  }),
  component: null,
});
const Text = defineComponent({
  name: "Text",
  description: "Text (with parentheses) → and an arrow",
  props: z.object({
    value: z.string(),
    label: z.string().default('a, "b" }'),
    size: z.enum(["sm", "md"]).optional(),
  }),
  component: null,
});
const Input = defineComponent({
  description: "",
  name: "Input",
  props: z.object({ value: bound, placeholder: z.string().optional() }),
  component: null,
});
const Button = defineComponent({
  description: "",
  name: "Button",
  props: z.object({
    label: z.string(),
    action: action().optional(),
    share: z.union([steps.OpenUrl.ref]).optional(),
  }),
  component: null,
});
const Stack = defineComponent({
  description: "",
  name: "Stack",
  props: z.object({
    children: z.array(z.union([Stat.ref, Chips.ref, Series.ref, Text.ref, Input.ref, Button.ref])),
    gap: z.number().default(4),
  }),
  component: null,
});
const Mix = defineFunction({
  name: "Mix",
  description: "Mixes two colors",
  params: z.object({ a: color, b: color, weight: z.number().default(0.5) }),
  returns: color.nullable(),
  fn: () => null,
});
const Notify = defineAction({
  name: "Notify",
  description: "Shows a message",
  params: z.object({ message: z.string(), level: z.enum(["info", "error"]).default("info") }),
});

const library = createLibrary({
  root: "Stack",
  components: [Stack, Stat, Chips, Series, Text, Input, Button],
  componentGroups: [
    {
      name: "Layout",
      components: ["Stack"],
      notes: ["- Stack(children) holds everything", "Stack(x) is not a signature here"],
    },
    { name: "Data", components: ["Stat", "Chips", "Series"] },
  ],
  functions: [Mix],
  actions: [Notify],
});

describe("prompt signatures", () => {
  const prompt = library.prompt();

  it("prints nullable as `| null`, `?` only for optional or default, and defaults", () => {
    expect(prompt).toContain(
      "Stat(value: number | null, format?: Format, previous?: number | null, color?: Color) — A number, with change vs previous",
    );
    expect(prompt).toContain(
      'Chips(name: string, type?: "single" | "multiple" = "multiple", items?: string[] = [], rules?: Rules, weights?: Record<string, number>)',
    );
    expect(prompt).toContain(
      'Series(values: (number | null)[], height?: 240 | 320, entries?: {key: string, kind?: "a" | "b" = "a"}[])',
    );
    expect(prompt).toContain("`= value` after an argument is the value used when it is left out.");
    expect(prompt).toContain(
      "@Mix(a: string, b: string, weight?: number = 0.5) → string | null — Mixes two colors",
    );
  });

  it("defines the named types once, after the signatures", () => {
    expect(prompt).toContain(
      [
        "### Types",
        'Format = "number" | "currency" | {type: "number" | "currency", currency?: string}',
        "Color = string",
        "Rules = {required?: boolean, min?: number}",
      ].join("\n"),
    );
  });

  it("puts a blank line between a group's signatures and its notes", () => {
    expect(prompt).toContain(
      "Stack(children: (Stat | Chips | Series | Text | Input | Button)[], gap?: number = 4)\n\n- Stack(children) holds everything",
    );
  });

  it("writes the same signatures from a spec file as from the library", () => {
    const { promptOptions: _, ...spec } = { ...library.toSpec(), promptOptions: undefined };
    expect(generateSystemPrompt({ library: spec })).toBe(library.prompt());
  });
});

describe("review cases", () => {
  const one = (props: z.ZodObject) =>
    createLibrary({
      root: "C",
      components: [defineComponent({ name: "C", description: "", props, component: null })],
    });
  const sig = (props: z.ZodObject) =>
    one(props)
      .prompt()
      .split("\n")
      .find((line) => line.startsWith("C("));

  it("prints a default only when it fills a left-out prop", () => {
    expect(sig(z.object({ a: z.number().default(1).optional() }))).toBe("C(a?: number)");
    expect(sig(z.object({ b: z.number().default(1).nullable() }))).toBe("C(b: number | null)");
    expect(sig(z.object({ c: z.number().optional().default(2) }))).toBe("C(c?: number = 2)");
    expect(sig(z.object({ d: z.number().nullable().default(4) }))).toBe("C(d?: number | null = 4)");
  });

  it("leaves out a default that changes on every read", () => {
    let n = 0;
    const lib = one(z.object({ id: z.string().default(() => String(n++)) }));
    expect(lib.prompt()).toBe(lib.prompt());
    expect(sig(z.object({ id: z.string().default(() => String(n++)) }))).toBe("C(id?: string)");
  });

  it("still prints a prompt for props JSON schema cannot hold", () => {
    expect(sig(z.object({ when: z.date().optional() }))).toBe("C(when?: any)");
  });

  it("never names zod's recursive types", () => {
    const tree: z.ZodType = z.lazy(() => z.object({ kids: z.array(tree) }));
    const holder = z.object({ tree });
    tagSchemaId(holder, "HasLazy");
    expect(one(z.object({ h: holder })).prompt()).not.toContain("__schema");
  });

  it("explains defaults that only a named type has", () => {
    const cfg = z.object({ d: z.number().default(5) });
    tagSchemaId(cfg, "Cfg");
    expect(one(z.object({ c: cfg })).prompt()).toContain("`= value` after an argument");
  });

  it("accepts null for a required nullable prop, as the prompt says", () => {
    const lib = one(z.object({ value: z.number().nullable(), label: z.string() }));
    expect(sig(z.object({ value: z.number().nullable(), label: z.string() }))).toBe(
      "C(value: number | null, label: string)",
    );
    const parsed = createParser(lib.toJSONSchema(), "C").parse('root = C(null, "x")');
    expect(parsed.meta.errors).toEqual([]);
    expect(parsed.root?.props).toEqual({ value: null, label: "x" });
    const missing = createParser(lib.toJSONSchema(), "C").parse("root = C()");
    expect(missing.meta.errors.map((e) => e.code)).toContain("missing-required");
  });
});

describe("final review cases", () => {
  it("prints a recursive named type used by a function without overflowing", () => {
    const node: z.ZodType = z.object({
      name: z.string(),
      get children() {
        return z.array(node).optional();
      },
    });
    tagSchemaId(node, "TreeNode");
    const Walk = defineFunction({
      name: "Walk",
      description: "Counts nodes",
      params: z.object({ tree: node }),
      returns: z.number(),
      fn: () => 0,
    });
    const lib = createLibrary({
      root: "Stack",
      components: [Stack, Text, Button, Stat, Chips, Series, Input],
      functions: [Walk],
    });
    expect(lib.prompt()).toContain("@Walk(tree: {name: string, children?: TreeNode[]}) → number");
  });

  it("leaves out a changing default inside a named type", () => {
    let n = 0;
    const opts = z.object({ t: z.string().default(() => String(n++)) });
    tagSchemaId(opts, "Opts");
    const C = defineComponent({
      name: "C",
      description: "",
      props: z.object({ o: opts }),
      component: null,
    });
    const lib = createLibrary({ root: "C", components: [C] });
    expect(lib.prompt()).toBe(lib.prompt());
    expect(lib.prompt()).toContain("Opts = {t?: string}");
  });
});

describe("QA cases", () => {
  it("leaves out a default that changes between reads", () => {
    const C = defineComponent({
      name: "C",
      description: "",
      props: z.object({
        id: z.string().default(() => Math.random().toString(36)),
        n: z.number().default(3),
      }),
      component: null,
    });
    expect(createLibrary({ root: "C", components: [C] }).prompt()).toContain(
      "C(id?: string, n?: number = 3)",
    );
  });

  it("prints the `= value` line only for real defaults", () => {
    const C = defineComponent({
      name: "C",
      description: "Shows E = mc² and other formulas",
      props: z.object({ f: z.enum(["a = b", "c"]) }),
      component: null,
    });
    expect(createLibrary({ root: "C", components: [C] }).prompt()).not.toContain("`= value`");
  });

  it("prints no `= value` line for a named type without defaults", () => {
    const opts = z.object({ a: z.string() });
    tagSchemaId(opts, "Opts");
    const C = defineComponent({
      name: "C",
      description: "",
      props: z.object({ o: opts }),
      component: null,
    });
    const prompt = createLibrary({ root: "C", components: [C] }).prompt();
    expect(prompt).toContain("Opts = {a: string}");
    expect(prompt).not.toContain("`= value`");
  });

  it("prints the `= value` line when a string literal holds a dash", () => {
    const C = defineComponent({
      name: "C",
      description: "",
      props: z.object({ k: z.enum(["a — b", "c"]), n: z.number().default(3) }),
      component: null,
    });
    expect(createLibrary({ root: "C", components: [C] }).prompt()).toContain("`= value`");
  });

  it("uses a placeholder, not a component-like name, when the library has no root", () => {
    const Card = defineComponent({
      name: "Card",
      description: "",
      props: z.object({ t: z.string() }),
      component: null,
    });
    const prompt = createLibrary({ components: [Card] } as never).prompt();
    expect(prompt).toContain("root = SomeComponent(...)");
    expect(prompt).not.toContain("root = Root(");
  });

  it("prints the values a TypeScript enum accepts, not its keys", () => {
    enum Size {
      Small = "sm",
      Large = "lg",
    }
    enum Level {
      Low,
      High,
    }
    const C = defineComponent({
      name: "C",
      description: "",
      props: z.object({ s: z.enum(Size), l: z.enum(Level) }),
      component: null,
    });
    const lib = createLibrary({ root: "C", components: [C] });
    expect(lib.toSpec().components.C!.signature).toBe('C(s: "sm" | "lg", l: 0 | 1)');
    const parsed = createParser(lib.toJSONSchema(), "C").parse('root = C("sm", 1)');
    expect(parsed.meta.errors).toEqual([]);
  });
});
