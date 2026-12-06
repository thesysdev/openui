import { describe, expect, it } from "vitest";
import { openAIMessageFormat } from "../../../index";
import type { Message } from "../../../types";

// AG-UI multimodal user content using typed image parts (per @ag-ui/core
// InputContentSchema 0.0.53). Outbound, Chat Completions wants image_url
// parts (data URI or absolute URL), matching the binary-part path.

describe("openAIMessageFormat image parts", () => {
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
  const urlImageUser: Message[] = [
    {
      id: "user-2",
      role: "user",
      content: [
        { type: "text", text: "Analysieren" },
        {
          type: "image",
          source: { type: "url", value: "https://example.com/cat.png", mimeType: "image/png" },
        },
      ],
    },
  ];

  it("maps a data-source image part to image_url with a data URI", () => {
    const result = openAIMessageFormat.toApi(dataImageUser) as any;
    expect(result[0].content).toEqual([
      { type: "text", text: "What is in this picture?" },
      { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } },
    ]);
  });

  it("maps a url-source image part to image_url with the url", () => {
    const result = openAIMessageFormat.toApi(urlImageUser) as any;
    expect(result[0].content).toEqual([
      { type: "text", text: "Analysieren" },
      { type: "image_url", image_url: { url: "https://example.com/cat.png" } },
    ]);
  });
});
