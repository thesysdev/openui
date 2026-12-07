import { z } from "zod/v4";

export const textContentSchema = z.object({
  text: z.string(),
});

export const textContentSpec = {
  name: "TextContent",
  description: "A block of text. Supports markdown: bold, italics, lists, links and inline code.",
  props: textContentSchema,
};
