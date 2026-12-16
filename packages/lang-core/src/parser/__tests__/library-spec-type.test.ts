import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createParser,
  generateSystemPrompt,
  type LibraryJSONSchema,
  type LibrarySpec,
} from "../../index";

// The shape `openui generate --spec` writes, cut down. With zod 4.6+, a named union of basic
// types such as intelligent-ui-library's `Length` (number | string) lands in `$defs` as a type
// array. Declared without `as const`, so TypeScript infers it the way it infers an imported
// spec.json: `type` is string[], not a literal.
const spec = {
  root: "Box",
  components: {
    Box: { signature: "Box(width?: Length)", description: "A box." },
  },
  schema: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: { Box: { $ref: "#/$defs/Box" } },
    required: ["Box"],
    additionalProperties: false,
    $defs: {
      Box: {
        type: "object",
        properties: { width: { $ref: "#/$defs/Length" } },
        additionalProperties: false,
        description: "A box.",
      },
      Length: { type: ["number", "string"] },
    },
  },
};

describe("a generated spec with a type array in $defs", () => {
  it("is a LibrarySpec without a cast", () => {
    expectTypeOf(spec).toExtend<LibrarySpec>();
    const library: LibrarySpec = spec;
    expect(library.root).toBe("Box");
  });

  it("is accepted by generateSystemPrompt", () => {
    expect(generateSystemPrompt({ library: spec })).toContain("Box(width?: Length)");
  });

  it("parses with its schema", () => {
    const result = createParser(spec.schema, "Box").parse('root = Box("50%")');
    expect(result.root?.props).toEqual({ width: "50%" });
  });
});

// `$defs` entries that use only keywords JSONSchemaDef does not list. Each one alone used to
// fail with TS2559 (no properties in common). zod writes a named z.discriminatedUnion or z.xor
// as `oneOf`, a named mix of z.literal values as `enum`, and a named intersection (zod 4.4 and
// older) as `allOf`; a named z.any (zod 4.3 and older, and the native SDKs) is just its `id`.
const keywordSpec = {
  root: "Box",
  components: {
    Box: { signature: "Box(shape: Shape, size: Size, style?: Style, child?: Node)" },
  },
  schema: {
    properties: { Box: { $ref: "#/$defs/Box" } },
    $defs: {
      Box: {
        type: "object",
        properties: {
          shape: { $ref: "#/$defs/Shape" },
          size: { $ref: "#/$defs/Size" },
          style: { $ref: "#/$defs/Style" },
          child: { $ref: "#/$defs/Node" },
        },
        required: ["shape", "size"],
        additionalProperties: false,
        id: "Box",
      },
      Shape: {
        oneOf: [
          {
            type: "object",
            properties: { kind: { type: "string", const: "circle" } },
            required: ["kind"],
            additionalProperties: false,
          },
          {
            type: "object",
            properties: { kind: { type: "string", const: "square" } },
            required: ["kind"],
            additionalProperties: false,
          },
        ],
        id: "Shape",
      },
      Size: { enum: ["auto", 1, 2], id: "Size" },
      Style: {
        allOf: [
          { type: "object", properties: { color: { type: "string" } } },
          { type: "object", properties: { border: { type: "boolean" } } },
        ],
        id: "Style",
      },
      Node: { id: "Node" },
    },
  },
};

describe("a generated spec with $defs that use other JSON Schema keywords", () => {
  it("is a LibrarySpec without a cast", () => {
    expectTypeOf(keywordSpec).toExtend<LibrarySpec>();
    const library: LibrarySpec = keywordSpec;
    expect(library.root).toBe("Box");
  });

  it("its $defs are LibraryJSONSchema $defs", () => {
    const defs: NonNullable<LibraryJSONSchema["$defs"]> = keywordSpec.schema.$defs;
    expect(Object.keys(defs)).toHaveLength(5);
  });

  it("is accepted by generateSystemPrompt and createParser", () => {
    expect(generateSystemPrompt({ library: keywordSpec })).toContain("Box(shape: Shape");
    const result = createParser(keywordSpec.schema, "Box").parse(
      'root = Box({kind: "circle"}, "auto")',
    );
    expect(result.root?.props).toMatchObject({ shape: { kind: "circle" }, size: "auto" });
  });
});
