import { describe, expect, it } from "vitest";
import { extractToolResult, McpToolError } from "../mcp";

describe("extractToolResult", () => {
  it("joins separate text blocks with a newline", () => {
    expect(
      extractToolResult({
        content: [
          { type: "text", text: "line one" },
          { type: "text", text: "line two" },
        ],
      }),
    ).toBe("line one\nline two");
  });

  it("does not merge separate JSON blocks into one value", () => {
    expect(
      extractToolResult({
        content: [
          { type: "text", text: '{"id":1}' },
          { type: "text", text: '{"id":2}' },
        ],
      }),
    ).toBe('{"id":1}\n{"id":2}');
  });

  it("parses a single text block as JSON", () => {
    expect(
      extractToolResult({ content: [{ type: "text", text: '{"id":1}' }] }),
    ).toEqual({ id: 1 });
  });

  it("prefers structuredContent over text content", () => {
    expect(
      extractToolResult({
        content: [{ type: "text", text: "ignored" }],
        structuredContent: { id: 1 },
      }),
    ).toEqual({ id: 1 });
  });

  const nonTextParts: Array<{ name: string; part: { type: string; [key: string]: unknown } }> = [
    { name: "image", part: { type: "image", data: "abc", mimeType: "image/png" } },
    { name: "audio", part: { type: "audio", data: "abc", mimeType: "audio/wav" } },
    {
      name: "resource_link",
      part: { type: "resource_link", uri: "file:///a.txt", name: "a.txt" },
    },
    {
      name: "embedded resource",
      part: { type: "resource", resource: { uri: "file:///a.txt", text: "hi" } },
    },
  ];

  it.each(nonTextParts)("returns the content blocks for a $name-only result", ({ part }) => {
    expect(extractToolResult({ content: [part] })).toEqual([part]);
  });

  it("returns null for an empty result", () => {
    expect(extractToolResult({ content: [] })).toBeNull();
  });

  it("joins text blocks in an error message with a newline", () => {
    let error: unknown;
    try {
      extractToolResult({
        content: [
          { type: "text", text: "first" },
          { type: "text", text: "second" },
        ],
        isError: true,
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(McpToolError);
    expect((error as McpToolError).toolErrorText).toBe("first\nsecond");
  });

  it("falls back to structuredContent for an error with no text", () => {
    let error: unknown;
    try {
      extractToolResult({
        content: [],
        structuredContent: { message: "boom" },
        isError: true,
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(McpToolError);
    expect((error as McpToolError).toolErrorText).toBe('{"message":"boom"}');
  });

  it("reports Unknown error for an error with no content", () => {
    let error: unknown;
    try {
      extractToolResult({ content: [], isError: true });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(McpToolError);
    expect((error as McpToolError).toolErrorText).toBe("Unknown error");
  });
});
