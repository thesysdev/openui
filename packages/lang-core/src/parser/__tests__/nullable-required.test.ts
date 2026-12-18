import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent, defineFunction } from "../../library";
import { evaluateElementProps } from "../../runtime/evaluate-tree";
import { createParser } from "../parser";
import type { OpenUIError } from "../types";
import { allowsNull } from "../validation";

const C = defineComponent({
  name: "C",
  description: "",
  props: z.object({
    value: z.number().nullable(),
    label: z.string(),
    box: z.object({ x: z.string().nullable() }).optional(),
  }),
  component: null,
});
const Show = defineComponent({
  name: "Show",
  description: "",
  props: z.object({ value: z.any() }),
  component: null,
});
const Pick = defineFunction({
  name: "Pick",
  description: "The value, or a fallback when it is null",
  params: z.object({ value: z.number().nullable() }),
  returns: z.string(),
  fn: ({ value }) => (value === null ? "none" : String(value)),
});
const lib = createLibrary({ root: "C", components: [C, Show], functions: [Pick] });
const schema = lib.toJSONSchema();
const parse = (program: string, root = "C") => createParser(schema, root).parse(program);

describe("a required prop whose schema allows null", () => {
  it("accepts null", () => {
    const result = parse('root = C(null, "x")');
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props).toEqual({ value: null, label: "x" });
  });

  it("is still missing-required when left out", () => {
    expect(parse("root = C()").meta.errors.map((e) => e.code)).toContain("missing-required");
  });

  it("accepts null inside an object", () => {
    const result = parse('root = C(1, "x", {x: null})');
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props["box"]).toEqual({ x: null });
  });

  it("does not change props whose schema rejects null", () => {
    expect(parse("root = C(1, null)").meta.errors.map((e) => e.code)).toContain("null-required");
  });

  it("passes null to a function argument that allows it", () => {
    const result = parse("root = Show(@Pick(null))", "Show");
    expect(result.meta.errors).toEqual([]);
    const errors: OpenUIError[] = [];
    const functions = { Pick: { ...schema.functions!["Pick"]!, fn: lib.functions["Pick"]!.fn } };
    const ctx = { getState: () => undefined, resolveRef: () => undefined, functions };
    const evaluated = evaluateElementProps(result.root!, {
      ctx,
      library: lib,
      store: null,
      errors,
    });
    expect(evaluated.props["value"]).toBe("none");
    expect(errors).toEqual([]);
  });
});

describe("a record with enum keys and nullable values", () => {
  const Chart = defineComponent({
    name: "Chart",
    description: "",
    props: z.object({ byDay: z.record(z.enum(["mon", "tue"]), z.number().nullable()) }),
    component: null,
  });
  const chartSchema = createLibrary({ root: "Chart", components: [Chart] }).toJSONSchema();
  const parseChart = (program: string) => createParser(chartSchema, "Chart").parse(program);

  it("accepts null for a key, as zod does", () => {
    const result = parseChart("root = Chart({mon: 1, tue: null})");
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props).toEqual({ byDay: { mon: 1, tue: null } });
  });

  it("still requires every key, as zod does", () => {
    expect(parseChart("root = Chart({mon: 1})").meta.errors.map((e) => e.code)).toContain(
      "missing-required",
    );
  });
});

describe("a record with enum keys and defaults", () => {
  it("fills a left-out key from the value default, as zod does", () => {
    const Chart = defineComponent({
      name: "Chart",
      description: "",
      props: z.object({ byDay: z.record(z.enum(["mon", "tue"]), z.number().default(7)) }),
      component: null,
    });
    const chartSchema = createLibrary({ root: "Chart", components: [Chart] }).toJSONSchema();
    const result = createParser(chartSchema, "Chart").parse("root = Chart({mon: 1})");
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props).toEqual({ byDay: { mon: 1, tue: 7 } });
  });
});

describe("allowsNull", () => {
  it("reads the ways a JSON schema allows null", () => {
    expect(allowsNull({ type: "null" })).toBe(true);
    expect(allowsNull({ type: ["string", "null"] })).toBe(true);
    expect(allowsNull({ const: null })).toBe(true);
    expect(allowsNull({ enum: ["a", null] })).toBe(true);
    expect(allowsNull({ anyOf: [{ type: "number" }, { type: "null" }] })).toBe(true);
    expect(allowsNull({ oneOf: [{ anyOf: [{ type: "null" }] }] })).toBe(true);
  });

  it("is false otherwise, also for an empty schema", () => {
    expect(allowsNull({ type: "number" })).toBe(false);
    expect(allowsNull({})).toBe(false);
    expect(allowsNull(undefined)).toBe(false);
    expect(allowsNull({ allOf: [{ type: "null" }] })).toBe(false);
  });
});
