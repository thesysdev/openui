import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../../library";
import { createParser, createStreamingParser } from "../parser";
import type { LibraryJSONSchema, MaterializeCtx, ValidationError } from "../types";
import { validateSchemaValue } from "../validation";

/**
 * Significant cases for the recursive validator (validateSchemaValue) and the
 * resolveInvalidValue edge rule — one test per behavior family:
 *
 *   1. recursive descent + error reporting (JSON-pointer paths, attribution)
 *   2. the edge rule — default → substitute; required → propagate; optional →
 *      prune; array items always pruned
 *   3. component elements in data slots
 *   4. conservative skips (composites, dynamic values, malformed schemas)
 *   5. streaming gates (required + enum deferred; scalar checks stay on)
 *
 * Each component below exposes the schema-under-test as its FIRST positional
 * arg, so `Comp(<value>)` maps `<value>` straight onto the interesting prop.
 */
const schema: LibraryJSONSchema = {
  $defs: {
    // arg0 → `info`: an object with a required key + typed leaves
    ObjBox: {
      properties: {
        info: {
          type: "object",
          properties: {
            author: { type: "string" },
            views: { type: "number" },
          },
          required: ["author"],
        },
      },
      required: [],
    },
    // arg0 → `rows`: an array whose items are objects with a required key
    ArrBox: {
      properties: {
        rows: {
          type: "array",
          items: {
            type: "object",
            properties: {
              label: { type: "string" },
              value: { type: "number" },
            },
            required: ["label"],
          },
        },
      },
      required: [],
    },
    // arg0 → `tags`: an array of scalar strings
    TagBox: {
      properties: {
        tags: { type: "array", items: { type: "string" } },
      },
      required: [],
    },
    // arg0 → `status`: an enum leaf
    EnumBox: {
      properties: {
        status: { enum: ["active", "inactive"] },
      },
      required: [],
    },
    // arg0 → `combo`: a composite (anyOf) that must be left unchecked
    AnyBox: {
      properties: {
        combo: { anyOf: [{ type: "string" }, { type: "number" }] },
      },
      required: [],
    },
    // arg0..2 → scalar params for top-level leaf checks
    ScalarBox: {
      properties: {
        title: { type: "string" },
        count: { type: "number" },
        flag: { type: "boolean" },
      },
      required: [],
    },
    // arg0 → `children`: array without `items` — elements are unchecked
    ListBox: {
      properties: { children: { type: "array" } },
      required: [],
    },
    // arg0 → `text`: a plain catalog component used as a nested prop value
    CardBox: {
      properties: { text: { type: "string" } },
      required: [],
    },
    // arg0 → `title`: REQUIRED scalar param — a type mismatch drops the component
    ReqScalar: {
      properties: { title: { type: "string" } },
      required: ["title"],
    },
    // arg0 → `theme`: REQUIRED param with a default — invalid/missing values fall back to it
    DefBox: {
      properties: { theme: { type: "string", default: "dark" } },
      required: ["theme"],
    },
    // arg0 → `children`: a component slot (anyOf of $refs)
    SlotBox: {
      properties: {
        children: { type: "array", items: { anyOf: [{ $ref: "#/$defs/CardBox" }] } },
      },
      required: [],
    },
    // args → `labels` (REQUIRED data array), `variant` (enum) — mirrors chart signatures
    ChartBox: {
      properties: {
        labels: { type: "array", items: { type: "string" } },
        variant: { enum: ["grouped", "stacked"] },
      },
      required: ["labels"],
    },
    // arg0 → `cfg`: nested keys with defaults at both required and optional edges
    NestDefBox: {
      properties: {
        cfg: {
          type: "object",
          properties: {
            mode: { enum: ["fast", "slow"], default: "fast" },
            retries: { type: "number", default: 3 },
          },
          required: ["mode"],
        },
      },
      required: [],
    },
  },
};

const parser = createParser(schema);

function errorsFor(src: string): ValidationError[] {
  return parser.parse(src).meta.errors;
}

/** Run validateSchemaValue directly against a raw schema fragment. */
function directErrors(value: unknown, s: unknown, partial = false): ValidationError[] {
  const ctx: MaterializeCtx = {
    syms: new Map(),
    cat: undefined,
    errors: [],
    unres: [],
    visited: new Set(),
    partial,
  };
  validateSchemaValue(value, s, "X", "/p", ctx);
  return ctx.errors;
}

describe("recursive descent & error reporting", () => {
  it("accepts valid values and reports violations with JSON-pointer paths + distinct codes", () => {
    expect(errorsFor('root = ObjBox({ author: "ann", views: 3 })')).toEqual([]);
    // wrong leaf type inside an object
    expect(errorsFor('root = ObjBox({ author: "ann", views: "lots" })')[0]).toMatchObject({
      code: "type-mismatch",
      component: "ObjBox",
      path: "/info/views",
    });
    // array item leaf, with element index
    expect(errorsFor('root = ArrBox([{ label: "a", value: "x" }])')[0]).toMatchObject({
      path: "/rows/0/value",
    });
    // missing vs null required keys carry distinct codes
    expect(errorsFor("root = ObjBox({ views: 3 })")[0]).toMatchObject({
      code: "missing-required",
      path: "/info/author",
    });
    expect(errorsFor("root = ObjBox({ author: null, views: 3 })")[0]).toMatchObject({
      code: "null-required",
      path: "/info/author",
    });
  });

  it("reports container-shape mismatches and accumulates independent errors", () => {
    expect(errorsFor('root = ObjBox("hello")')[0].message).toContain(
      "expects object but got string",
    );
    expect(errorsFor("root = TagBox(42)")[0].message).toContain("expects array but got number");
    // an object with dynamic parts is still an object at runtime — flagged
    expect(errorsFor("root = ScalarBox({ a: $x })")[0].message).toContain(
      "expects string but got object",
    );
    // three violations spread over two array elements
    const byPath = errorsFor('root = ArrBox([{ label: 1 }, { value: "x" }])')
      .map((e) => `${e.code}:${e.path}`)
      .sort();
    expect(byPath).toEqual([
      "missing-required:/rows/1/label",
      "type-mismatch:/rows/0/label",
      "type-mismatch:/rows/1/value",
    ]);
    // arg validation and excess-args reporting are independent
    expect(
      errorsFor('root = ScalarBox(1, 1, true, "extra")')
        .map((e) => e.code)
        .sort(),
    ).toEqual(["excess-args", "type-mismatch"]);
  });

  it("messages are self-sufficient and attributed to the defining statement", () => {
    // top-level required violations carry the typed component signature
    expect(errorsFor("root = ReqScalar()")[0].message).toBe(
      'missing required field "/title" — signature: ReqScalar(title*: string)',
    );
    expect(errorsFor('root = ChartBox(null, "grouped")')[0].message).toBe(
      'required field "/labels" cannot be null — signature: ChartBox(labels*: array, variant: "grouped"|"stacked")',
    );
    // unknown components list the catalog
    expect(errorsFor("root = Nope()")[0].message).toContain("Available components: ObjBox, ArrBox");
    // errors point at the statement that defines the component
    expect(
      errorsFor('root = ListBox([inner])\ninner = ObjBox({ author: "ann", views: "lots" })')[0],
    ).toMatchObject({ component: "ObjBox", statementId: "inner" });
  });
});

describe("resolveInvalidValue — the edge rule (default → required → prune)", () => {
  it("prunes invalid values on OPTIONAL edges and ARRAY ITEMS — component survives", () => {
    // nested optional key
    expect(
      parser.parse('root = ObjBox({ author: "ann", views: "lots" })').root?.props.info,
    ).toEqual({ author: "ann" });
    // optional top-level param
    const top = parser.parse("root = ScalarBox(5)");
    expect(top.root).not.toBeNull();
    expect(top.root?.props).not.toHaveProperty("title");
    // optional param holding an unrepairable object (missing required key)
    expect(parser.parse("root = ObjBox({ views: 3 })").root?.props).not.toHaveProperty("info");
    // array items: siblings survive, a required-key violation is absorbed by the item edge
    expect(parser.parse('root = TagBox(["a", 2, "c"])').root?.props.tags).toEqual(["a", "c"]);
    expect(
      parser.parse('root = ArrBox([{ label: "a", value: 1 }, { value: 2 }])').root?.props.rows,
    ).toEqual([{ label: "a", value: 1 }]);
  });

  it("propagates through REQUIRED edges: parent pruned at an optional edge, or component dropped", () => {
    // info.author (required) invalid → info invalid → info optional → pruned
    const nested = parser.parse('root = ObjBox({ author: { first: "a" }, views: 3 })');
    expect(nested.root).not.toBeNull();
    expect(nested.root?.props).not.toHaveProperty("info");
    // required param invalid with no default → component drops
    expect(parser.parse("root = ReqScalar(5)").root).toBeNull();
  });

  it("substitutes schema defaults at every edge; absent/null required keys fill silently", () => {
    // top-level required param: default rescues an invalid value (error kept) and a missing one (silent)
    const def = parser.parse("root = DefBox(5)");
    expect(def.root?.props.theme).toBe("dark");
    expect(def.meta.errors).toHaveLength(1);
    expect(parser.parse("root = DefBox()").meta.errors).toEqual([]);
    // top-level optional param: default wins over pruning (error kept)
    const opt = parser.parse('root = NestDefBox({ mode: "warp", retries: 1 })');
    expect(opt.root?.props.cfg).toEqual({ mode: "fast", retries: 1 });
    expect(opt.meta.errors[0]).toMatchObject({ code: "type-mismatch", path: "/cfg/mode" });
    // nested optional key with default
    expect(
      parser.parse('root = NestDefBox({ mode: "slow", retries: "many" })').root?.props.cfg,
    ).toEqual({ mode: "slow", retries: 3 });
    // absent and null required keys fill from defaults without an error
    const absent = parser.parse("root = NestDefBox({ retries: 2 })");
    expect(absent.root?.props.cfg).toEqual({ mode: "fast", retries: 2 });
    expect(absent.meta.errors).toEqual([]);
    const nulled = parser.parse("root = NestDefBox({ mode: null, retries: 2 })");
    expect(nulled.root?.props.cfg).toEqual({ mode: "fast", retries: 2 });
    expect(nulled.meta.errors).toEqual([]);
  });
});

describe("components in data slots", () => {
  it("elements in data slots follow the edge rule: drop on required, prune on optional/items", () => {
    // hbc = HorizontalBarChart(Card([]), [], "grouped") — the motivating case.
    const dropped = parser.parse('root = ChartBox(CardBox("x"), "grouped")');
    expect(dropped.root).toBeNull();
    expect(dropped.meta.errors[0].message).toContain('expects array but got component "CardBox"');
    // optional enum leaf → prop pruned
    const pruned = parser.parse('root = ChartBox(["a"], CardBox("x"))');
    expect(pruned.root?.props).not.toHaveProperty("variant");
    expect(pruned.meta.errors[0].message).toContain("expects a literal value but got component");
    // data-array item → item pruned, siblings survive
    expect(parser.parse('root = TagBox(["a", CardBox("x"), "b"])').root?.props.tags).toEqual([
      "a",
      "b",
    ]);
  });

  it("component slots ($ref/anyOf) accept any component; a misplaced component's own args still validate", () => {
    const slot = parser.parse('root = SlotBox([CardBox("hi"), EnumBox("active")])');
    expect(slot.meta.errors).toEqual([]);
    expect((slot.root?.props.children as unknown[]).length).toBe(2);
    // both the position error and the component's own arg error surface
    const errors = errorsFor("root = ObjBox({ author: CardBox(9) })");
    expect(errors).toHaveLength(2);
    expect(errors.find((e) => e.component === "CardBox")).toMatchObject({ path: "/text" });
    expect(errors.find((e) => e.component === "ObjBox")).toMatchObject({ path: "/info/author" });
  });
  it("data in a component slot is a type-mismatch and is pruned, also through a reference", () => {
    const inline = parser.parse(
      'root = SlotBox([CardBox("hi"), { text: "a" }, "b", 3, [CardBox("x")]])',
    );
    expect(inline.root?.props.children).toHaveLength(1);
    expect(inline.meta.errors.map((e) => e.message)).toEqual([
      'field "/children/1" expects CardBox but got plain object',
      'field "/children/2" expects CardBox but got string',
      'field "/children/3" expects CardBox but got number',
      'field "/children/4" expects CardBox but got array',
    ]);
    const viaRef = parser.parse('root = SlotBox(items)\nitems = [{ text: "a" }]');
    expect(viaRef.root?.props.children).toEqual([]);
    expect(viaRef.meta.errors[0]).toMatchObject({ code: "type-mismatch", path: "/children/0" });
  });
  it("a $ref to a non-component def (e.g. a recursive object) is not a component slot", () => {
    const p = createParser({
      properties: { Tree: {} },
      $defs: {
        Tree: { properties: { node: { $ref: "#/$defs/__schema0" } }, required: ["node"] },
        __schema0: { type: "object", properties: { label: { type: "string" } } },
      },
    });
    const r = p.parse('root = Tree({ label: "a" })');
    expect(r.meta.errors).toEqual([]);
    expect(r.root?.props.node).toEqual({ label: "a" });
  });
});

describe("conservative skips", () => {
  it("skips dynamic values, composites, null/omitted args, and extra keys", () => {
    expect(errorsFor('root = TagBox(["a", $x])')).toEqual([]); // $var resolves at runtime
    expect(errorsFor('root = ObjBox({ author: "a", views: Sum([1, 2]) })')).toEqual([]); // builtin
    expect(errorsFor("root = AnyBox({ anything: true })")).toEqual([]); // anyOf composite
    expect(errorsFor("root = ObjBox(null)")).toEqual([]); // absence is the parent's concern
    expect(errorsFor("root = ObjBox()")).toEqual([]);
    expect(errorsFor('root = ObjBox({ author: "a", bonus: 99 })')).toEqual([]); // undeclared keys
    expect(errorsFor('root = ListBox([1, "a", true])')).toEqual([]); // array without `items`
  });

  it("skips malformed/uncheckable schemas and applies documented leaf edges (direct)", () => {
    expect(directErrors(5, undefined)).toEqual([]);
    expect(directErrors(5, "string")).toEqual([]);
    expect(directErrors(5, { $ref: "#/$defs/Thing" })).toEqual([]);
    expect(directErrors(5, { oneOf: [{ type: "string" }] })).toEqual([]);
    expect(directErrors([5], { type: "array", items: [{ type: "string" }] })).toEqual([]); // tuple
    expect(directErrors("x", { type: "date" })).toEqual([]); // unknown type keyword
    expect(directErrors({}, { type: "object", required: "author" })).toEqual([]); // non-array required
    // ...but `required` works even without `properties`
    expect(directErrors({}, { type: "object", required: ["a"] })[0]).toMatchObject({
      code: "missing-required",
    });
    // leaf edges: integer ≈ number (floats pass), const ≈ single-value enum,
    // non-scalar values never judged against enums
    expect(directErrors(1.5, { type: "integer" })).toEqual([]);
    expect(directErrors("3", { type: "integer" })).toHaveLength(1);
    expect(directErrors("loose", { const: "fixed" })[0].message).toContain('one of ["fixed"]');
    expect(directErrors({ a: 1 }, { enum: ["active"] })).toEqual([]);
  });
});

describe("streaming gates", () => {
  it("defers required-key and enum checks while partial, then reports them on completion", () => {
    const req = createStreamingParser(schema);
    expect(req.push("root = ObjBox({ views: 3 ").meta.errors).toEqual([]);
    expect(req.push("})\n").meta.errors[0]).toMatchObject({
      code: "missing-required",
      path: "/info/author",
      statementId: "root",
    });
    const en = createStreamingParser(schema);
    expect(en.push('root = EnumBox("bogus" ').meta.errors).toEqual([]);
    expect(en.push(")\n").meta.errors[0]).toMatchObject({ path: "/status" });
  });

  it("keeps scalar type checks on mid-stream (only structure and enums defer)", () => {
    const sp = createStreamingParser(schema);
    const res = sp.push('root = ObjBox({ author: "a", views: "lots" ');
    expect(res.meta.incomplete).toBe(true);
    expect(res.meta.errors.find((e) => e.code === "type-mismatch")).toMatchObject({
      path: "/info/views",
    });
    // same gating verified directly on a partial ctx
    expect(directErrors({}, { type: "object", required: ["a"] }, true)).toEqual([]);
    expect(directErrors("act", { enum: ["active"] }, true)).toEqual([]);
    expect(directErrors(5, { type: "string" }, true)).toHaveLength(1);
  });
});

describe("union-typed array items", () => {
  const Point = defineComponent({
    name: "Point",
    description: "Data point",
    props: z.object({ x: z.number(), y: z.number() }),
    component: null,
  });

  const Series = defineComponent({
    name: "Series",
    description: "One data series; use null for a missing value",
    props: z.object({
      category: z.string(),
      values: z.array(z.number().nullable()),
    }),
    component: null,
  });

  const BarChart = defineComponent({
    name: "BarChart",
    description: "Bar chart",
    props: z.object({
      labels: z.array(z.string()),
      series: z.array(Series.ref),
    }),
    component: null,
  });

  const Card = defineComponent({
    name: "Card",
    description: "Container card",
    props: z.object({
      children: z.array(z.union([BarChart.ref, Point.ref])),
    }),
    component: null,
  });

  const UnionBox = defineComponent({
    name: "UnionBox",
    description: "Component exercising union-typed arrays",
    props: z.object({
      strOrNum: z.array(z.union([z.string(), z.number()])).optional(),
      boolOrNull: z.array(z.union([z.boolean(), z.null()])).optional(),
      strNumOrNull: z.array(z.union([z.string(), z.number(), z.null()])).optional(),
      nullableUnion: z.array(z.union([z.string(), z.number()]).nullable()).optional(),
      matrix: z.array(z.array(z.number().nullable())).optional(),
      nullableMatrix: z.array(z.array(z.number().nullable()).nullable()).optional(),
      nullableArr: z.array(z.number().nullable()).nullable().optional(),
      nullableRows: z
        .array(z.object({ values: z.array(z.number().nullable()) }).nullable())
        .optional(),
      enumOrNull: z.array(z.enum(["active", "inactive"]).nullable()).optional(),
      litOrNull: z.array(z.union([z.literal(1), z.literal(2), z.null()])).optional(),
      strOrPoint: z.array(z.union([z.string(), Point.ref])).optional(),
      numOrAny: z.array(z.union([z.number(), z.any()])).optional(),
      mixedArrOrScalar: z
        .array(z.union([z.string(), z.number(), z.array(z.number().nullable())]))
        .optional(),
    }),
    component: null,
  });

  const chartLib = createLibrary({
    components: [Card, BarChart, Series, Point, UnionBox],
    root: "Card",
  });
  const chartSchema = chartLib.toJSONSchema();
  const chartParser = createParser(chartSchema, "Card");
  const unionParser = createParser(chartSchema, "UnionBox");

  it("reproduces #1967: validates (number | null)[] items in Series.values", () => {
    const valid = chartParser.parse(
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, null, 30])',
    );
    expect(valid.meta.errors).toEqual([]);
    const validSeries = (valid.root?.props.children as any[])[0].props.series[0];
    expect(validSeries.props.values).toEqual([10, null, 30]);

    const withString = chartParser.parse(
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, "twenty", 30])',
    );
    expect(withString.meta.errors).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        component: "Series",
        path: "/values/1",
        statementId: "s",
        message: 'field "/values/1" expects number | null but got string',
      }),
    ]);
    expect((withString.root?.props.children as any[])[0].props.series[0].props.values).toEqual([
      10, 30,
    ]);

    const withComponent = chartParser.parse(
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, Point(1, 2), 30])',
    );
    expect(withComponent.meta.errors).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        component: "Series",
        path: "/values/1",
        statementId: "s",
        message: 'field "/values/1" expects number | null but got component "Point"',
      }),
    ]);
    expect((withComponent.root?.props.children as any[])[0].props.series[0].props.values).toEqual([
      10, 30,
    ]);

    const withComponentRef = chartParser.parse(
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, p, 30])\np = Point(1, 2)',
    );
    expect(withComponentRef.meta.errors).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        component: "Series",
        path: "/values/1",
        statementId: "s",
        message: 'field "/values/1" expects number | null but got component "Point"',
      }),
    ]);
    expect(withComponentRef.meta.orphaned).toEqual([]);

    const allStrings = chartParser.parse(
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", ["ten", "twenty"])',
    );
    expect(allStrings.meta.errors.map((e) => [e.code, e.path, e.message])).toEqual([
      ["type-mismatch", "/values/0", 'field "/values/0" expects number | null but got string'],
      ["type-mismatch", "/values/1", 'field "/values/1" expects number | null but got string'],
    ]);
    expect((allStrings.root?.props.children as any[])[0].props.series[0].props.values).toEqual([]);

    // Non-list and dynamic expressions preserve existing behavior
    const nonList = chartParser.parse(
      'root = Card([c])\nc = BarChart(["a"], [s])\ns = Series("Sales", "not a list")',
    );
    expect(nonList.meta.errors[0]).toMatchObject({
      code: "type-mismatch",
      component: "Series",
      path: "/values",
    });
    expect(
      chartParser.parse(
        'root = Card([c])\nc = BarChart(["a", "b"], [s])\ns = Series("Sales", [10, $val, @Sum([1, 2]), 30])',
      ).meta.errors,
    ).toEqual([]);
  });

  it("validates general scalar union arrays: (string|number)[], (boolean|null)[], (string|number|null)[], enums and literals", () => {
    expect(unionParser.parse('root = UnionBox(["a", 1, "b", 2])').meta.errors).toEqual([]);
    const badStrNum = unionParser.parse('root = UnionBox(["a", true, { k: 1 }, Point(1, 2)])');
    expect(badStrNum.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/strOrNum/1", 'field "/strOrNum/1" expects string | number but got boolean'],
      ["/strOrNum/2", 'field "/strOrNum/2" expects string | number but got object'],
      ["/strOrNum/3", 'field "/strOrNum/3" expects string | number but got component "Point"'],
    ]);
    expect(badStrNum.root?.props.strOrNum).toEqual(["a"]);

    expect(unionParser.parse("root = UnionBox(null, [true, null, false])").meta.errors).toEqual([]);
    const badBoolNull = unionParser.parse('root = UnionBox(null, [true, "false", 0])');
    expect(badBoolNull.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/boolOrNull/1", 'field "/boolOrNull/1" expects boolean | null but got string'],
      ["/boolOrNull/2", 'field "/boolOrNull/2" expects boolean | null but got number'],
    ]);
    expect(badBoolNull.root?.props.boolOrNull).toEqual([true]);

    expect(unionParser.parse('root = UnionBox(null, null, ["a", 42, null])').meta.errors).toEqual(
      [],
    );
    const badStrNumNull = unionParser.parse('root = UnionBox(null, null, ["a", false, [1, 2]])');
    expect(badStrNumNull.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/strNumOrNull/1", 'field "/strNumOrNull/1" expects string | number | null but got boolean'],
      ["/strNumOrNull/2", 'field "/strNumOrNull/2" expects string | number | null but got array'],
    ]);
    expect(badStrNumNull.root?.props.strNumOrNull).toEqual(["a"]);

    // Enum and literal unions inside arrays
    expect(
      unionParser.parse(
        'root = UnionBox(null, null, null, null, null, null, null, null, ["active", null, "inactive"], [1, null, 2])',
      ).meta.errors,
    ).toEqual([]);
    const badEnumLit = unionParser.parse(
      'root = UnionBox(null, null, null, null, null, null, null, null, ["active", "bogus", 12], [1, 3, "two"])',
    );
    expect(badEnumLit.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/enumOrNull/1", 'field "/enumOrNull/1" expects "active"|"inactive" | null but got "bogus"'],
      ["/enumOrNull/2", 'field "/enumOrNull/2" expects "active"|"inactive" | null but got number'],
      ["/litOrNull/1", 'field "/litOrNull/1" expects 1 | 2 | null but got 3'],
      ["/litOrNull/2", 'field "/litOrNull/2" expects 1 | 2 | null but got string'],
    ]);
    expect(badEnumLit.root?.props.enumOrNull).toEqual(["active"]);
    expect(badEnumLit.root?.props.litOrNull).toEqual([1]);

    // JSON Schema oneOf and type-array forms directly
    expect(
      directErrors([1, null, "x"], {
        type: "array",
        items: { oneOf: [{ type: "number" }, { type: "null" }] },
      }),
    ).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        path: "/p/2",
        message: 'field "/p/2" expects number | null but got string',
      }),
    ]);
    expect(
      directErrors([1, null, "x"], {
        type: "array",
        items: { type: ["number", "null"] },
      }),
    ).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        path: "/p/2",
        message: 'field "/p/2" expects number | null but got string',
      }),
    ]);
    expect(
      directErrors(["a", 1, false], {
        type: "array",
        items: { type: ["string", "number"] },
      }),
    ).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        path: "/p/2",
        message: 'field "/p/2" expects string | number but got boolean',
      }),
    ]);
  });

  it("validates nested and nullable array items", () => {
    // Nested anyOf: z.array(z.union([z.string(), z.number()]).nullable())
    const nestedUnion = unionParser.parse(
      'root = UnionBox(null, null, null, ["a", 1, null, true])',
    );
    expect(nestedUnion.meta.errors.map((e) => [e.path, e.message])).toEqual([
      [
        "/nullableUnion/3",
        'field "/nullableUnion/3" expects string | number | null but got boolean',
      ],
    ]);
    expect(nestedUnion.root?.props.nullableUnion).toEqual(["a", 1, null]);

    // 2D matrix: (number | null)[][]
    const matrix = unionParser.parse(
      'root = UnionBox(null, null, null, null, [[1, null], [2, "bad"]])',
    );
    expect(matrix.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/matrix/1/1", 'field "/matrix/1/1" expects number | null but got string'],
    ]);
    expect(matrix.root?.props.matrix).toEqual([[1, null], [2]]);

    // Nullable nested array items: ((number | null)[] | null)[]
    const nullableMatrix = unionParser.parse(
      'root = UnionBox(null, null, null, null, null, [[1, null], null, [2, "bad"]])',
    );
    expect(nullableMatrix.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/nullableMatrix/2/1", 'field "/nullableMatrix/2/1" expects number | null but got string'],
    ]);
    expect(nullableMatrix.root?.props.nullableMatrix).toEqual([[1, null], null, [2]]);

    // Nullable top-level array prop: (number | null)[] | null
    expect(
      unionParser.parse("root = UnionBox(null, null, null, null, null, null, null)").meta.errors,
    ).toEqual([]);
    const nullableArr = unionParser.parse(
      'root = UnionBox(null, null, null, null, null, null, [1, "bad", null])',
    );
    expect(nullableArr.meta.errors.map((e) => [e.path, e.message])).toEqual([
      ["/nullableArr/1", 'field "/nullableArr/1" expects number | null but got string'],
    ]);
    expect(nullableArr.root?.props.nullableArr).toEqual([1, null]);

    // Nullable object array items containing union arrays
    const nullableRows = unionParser.parse(
      'root = UnionBox(null, null, null, null, null, null, null, [{ values: [1, "bad"] }, null])',
    );
    expect(nullableRows.meta.errors.map((e) => [e.path, e.message])).toEqual([
      [
        "/nullableRows/0/values/1",
        'field "/nullableRows/0/values/1" expects number | null but got string',
      ],
    ]);
    expect(nullableRows.root?.props.nullableRows).toEqual([{ values: [1] }, null]);
  });

  it("does not regress component unions, mixed scalar+component unions, any unions, or mixed array+scalar unions", () => {
    // Component union slot still accepts components and rejects plain data
    expect(
      chartParser.parse('root = Card([Point(1, 2), BarChart(["a"], [Series("s", [1])])])').meta
        .errors,
    ).toEqual([]);
    const dataInSlot = chartParser.parse("root = Card([{ x: 1, y: 2 }])");
    expect(dataInSlot.meta.errors[0]).toMatchObject({
      code: "type-mismatch",
      path: "/children/0",
    });

    // Mixed scalar + component union array (e.g. List.items: (string | ListItem)[])
    expect(
      unionParser.parse(
        'root = UnionBox(null, null, null, null, null, null, null, null, null, null, ["hello", Point(1, 2)])',
      ).meta.errors,
    ).toEqual([]);

    // Union containing z.any()
    expect(
      unionParser.parse(
        'root = UnionBox(null, null, null, null, null, null, null, null, null, null, null, [1, "anything", Point(1, 2)])',
      ).meta.errors,
    ).toEqual([]);

    // Union mixing scalar and array branches (e.g. Column.values)
    expect(
      unionParser.parse(
        'root = UnionBox(null, null, null, null, null, null, null, null, null, null, null, null, ["a", 1, [2, null]])',
      ).meta.errors,
    ).toEqual([]);
  });

  it("validates union-typed array items identically in streaming parser and defers enum membership mid-stream", () => {
    const program =
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, "twenty", 30])\n';
    const sp = createStreamingParser(chartSchema, "Card");
    const mid = sp.push(
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, "twenty"',
    );
    expect(mid.meta.incomplete).toBe(true);
    expect(mid.meta.errors).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        component: "Series",
        path: "/values/1",
        statementId: "s",
      }),
    ]);
    const end = sp.push(", 30])\n", true);
    expect(end.meta.incomplete).toBe(false);
    expect(end.meta.errors).toEqual(chartParser.parse(program).meta.errors);
    expect(end.root).toEqual(chartParser.parse(program).root);

    // Character-by-character streaming with Point(1, 2) inside Series.values
    const compProgram =
      'root = Card([c])\nc = BarChart(["a", "b", "c"], [s])\ns = Series("Sales", [10, Point(1, 2), 30])\n';
    const spChar = createStreamingParser(chartSchema, "Card");
    for (const ch of compProgram) spChar.push(ch);
    const compEnd = spChar.getResult(true);
    const compBatch = chartParser.parse(compProgram);
    expect(compEnd.meta.errors).toEqual(compBatch.meta.errors);
    expect(compEnd.root).toEqual(compBatch.root);

    // Enum union inside array defers enum membership while partial, catches wrong JS type immediately
    const spEnum = createStreamingParser(chartSchema, "UnionBox");
    expect(
      spEnum.push('root = UnionBox(null, null, null, null, null, null, null, null, ["act').meta
        .errors,
    ).toEqual([]);
    expect(spEnum.push('"])\n', true).meta.errors).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        path: "/enumOrNull/0",
        message: 'field "/enumOrNull/0" expects "active"|"inactive" | null but got "act"',
      }),
    ]);

    const spEnumWrongType = createStreamingParser(chartSchema, "UnionBox");
    expect(
      spEnumWrongType.push("root = UnionBox(null, null, null, null, null, null, null, null, [123")
        .meta.errors,
    ).toEqual([
      expect.objectContaining({
        code: "type-mismatch",
        path: "/enumOrNull/0",
      }),
    ]);
  });
});
