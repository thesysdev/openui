import { z } from "zod/v4";

export const LabelSchema = z.object({ text: z.union([z.string(), z.number()]) });

export type LabelProps = z.infer<typeof LabelSchema>;
