import { z } from "zod/v4";
import { color } from "../schemas";

export const CaptionSchema = z.object({
  text: z.union([z.string(), z.number()]),
  color: color.optional(),
});

export type CaptionProps = z.infer<typeof CaptionSchema>;
