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
  name: "Input",
  props: z.object({ value: bound, placeholder: z.string().optional() }),
  component: null,
});
const Button = defineComponent({
  name: "Button",
  props: z.object({
    label: z.string(),
    action: action().optional(),
    share: z.union([steps.OpenUrl.ref]).optional(),
  }),
  component: null,
});
const Stack = defineComponent({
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
      "@Mix(a: Color, b: Color, weight?: number = 0.5) → Color | null — Mixes two colors",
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
