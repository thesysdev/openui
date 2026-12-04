import { describe, expect, it } from "vitest";
import { openAIConversationMessageFormat } from "../../../index";
import type { Message } from "../../../types";

// AG-UI multimodal user content using typed image parts (per @ag-ui/core
// InputContentSchema 0.0.53). Outbound, the Responses API wants input_image
// parts with the image source as image_url (data URI or absolute URL).

describe("openAIConversationMessageFormat image parts", () => {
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
        { type: "text", text: "Describe this diagram." },
        {
          type: "image",
          source: { type: "url", value: "https://example.com/cat.png", mimeType: "image/png" },
        },
      ],
    },
  ];

  it("maps a data-source image part to input_image with a data URI", () => {
    const result = openAIConversationMessageFormat.toApi(dataImageUser) as any;
    expect(result[0].content).toEqual([
      { type: "input_text", text: "What is in this picture?" },
      { type: "input_image", image_url: "data:image/png;base64,iVBORw0KGgo=", detail: "auto" },
    ]);
  });

  it("maps a url-source image part to input_image with the url", () => {
    const result = openAIConversationMessageFormat.toApi(urlImageUser) as any;
    expect(result[0].content).toEqual([
      { type: "input_text", text: "Describe this diagram." },
      { type: "input_image", image_url: "https://example.com/cat.png", detail: "auto" },
    ]);
  });
});
