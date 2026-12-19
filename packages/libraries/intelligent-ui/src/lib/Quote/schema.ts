import { z } from "zod/v4";

export const QuoteSchema = z.object({
  text: z.union([z.string(), z.number()]),
  cite: z.string().optional(),
});

export type QuoteProps = z.infer<typeof QuoteSchema>;
