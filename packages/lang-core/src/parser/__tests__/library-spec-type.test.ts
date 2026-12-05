import { describe, expect, expectTypeOf, it } from "vitest";
import { createParser, generateSystemPrompt, type LibrarySpec } from "../../index";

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
