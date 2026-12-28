import { z } from "zod/v4";
import { color } from "../schemas";

export const TitleSchema = z.object({
  text: z.union([z.string(), z.number()]),
  size: z.enum(["sm", "md", "lg", "xl", "2xl", "3xl"]).optional(),
  color: color.optional(),
});

export type TitleProps = z.infer<typeof TitleSchema>;
