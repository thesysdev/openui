import { describe, expect, it } from "vitest";
import { langGraphMessageFormat } from "../../../index";
import type { Message } from "../../../types";

// AG-UI multimodal user content using typed image parts (per @ag-ui/core
// InputContentSchema 0.0.53: image parts carry source.type "data"|"url",
// value, mimeType). Outbound, human messages must carry media as
// LangChain-style parts — not collapse to a text-only string.

describe("langGraphMessageFormat image parts", () => {
  const dataImageUser: Message[] = [
    {
      id: "user-1",
      role: "user",
      content: [
        { type: "text", text: "What is in this picture?" },
        { type: "image", source: { type: "data", value: "iVBORw0KGgo=", mimeType: "image/png" } },
      ],
    },
  ];

  it("keeps image content structured for outbound instead of stringifying", () => {
    const result = langGraphMessageFormat.toApi(dataImageUser) as any;
    const content = result[0].content;
    expect(Array.isArray(content)).toBe(true);
    // LangChain's legacy shape (not the Anthropic-style source block):
    // portable across @langchain/core versions.
    expect(content).toEqual([
      { type: "text", text: "What is in this picture?" },
      { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } },
    ]);
  });

  it("returns a plain string when content is text-only (back-compat)", () => {
    const messages: Message[] = [{ id: "user-2", role: "user", content: "just text" }];
    const result = langGraphMessageFormat.toApi(messages) as any;
    expect(result[0].content).toBe("just text");
  });
});
