import { z } from "zod/v4";

export const calloutSchema = z.object({
  variant: z.enum(["info", "success", "warning", "error"]),
  title: z.string(),
  description: z.string().optional(),
});

export const calloutSpec = {
  name: "Callout",
  description: "A highlighted message for tips, results, warnings or errors.",
  props: calloutSchema,
};
