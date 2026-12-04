import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import {
  createLibrary,
  defineComponent,
  extractToolResult,
  generateSystemPrompt,
  type LibraryJSONSchema,
  type LibrarySpec,
  type McpClientLike,
  type ToolSpec,
} from "../index";

// These run under `tsc -p tsconfig.test.json`: each `expectTypeOf` and typed
// assignment is the check, the runtime asserts only keep vitest honest.

describe("ToolSpec", () => {
  it("takes a tool with no outputSchema", () => {
    const tool: ToolSpec = { name: "create_issue", inputSchema: { type: "object" } };
    const prompt = generateSystemPrompt({
      library: { components: { Card: { signature: "Card()" } } },
      promptOptions: { tools: [tool] },
    });
    expect(prompt).toContain("create_issue");
  });

  it("takes an MCP listTools() tool", () => {
    expectTypeOf<Tool>().toExtend<ToolSpec>();
    expectTypeOf<Awaited<ReturnType<Client["listTools"]>>["tools"]>().toExtend<ToolSpec[]>();
  });
});

describe("library.toSpec()", () => {
  const Card = defineComponent({
    name: "Card",
    props: z.object({ title: z.string() }),
    description: "A card",
    component: null,
  });
  const library = createLibrary({ components: [Card], root: "Card" });

  it("returns a LibrarySpec with its schema", () => {
    const spec = library.toSpec();
    expectTypeOf(spec).toExtend<LibrarySpec>();
    expectTypeOf(spec.schema).toEqualTypeOf<LibraryJSONSchema>();
    const withSchema: LibrarySpec & { schema: LibraryJSONSchema } = spec;
    expect(withSchema.schema.$defs?.["Card"]).toBeDefined();
  });
});

describe("McpClientLike", () => {
  it("takes the MCP SDK Client", () => {
    expectTypeOf<Client>().toExtend<McpClientLike>();
  });

  it("extractToolResult takes what Client.callTool returns", () => {
    expectTypeOf<Awaited<ReturnType<Client["callTool"]>>>().toExtend<
      Parameters<typeof extractToolResult>[0]
    >();
    // A legacy result carries `toolResult` and no `content`.
    expect(extractToolResult({ toolResult: 1 })).toBeNull();
    expect(extractToolResult({ structuredContent: { n: 1 } })).toEqual({ n: 1 });
  });
});
