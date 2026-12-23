import { z } from "zod/v4";

export const MarkdownSchema = z.object({ text: z.union([z.string(), z.number()]) });

export type MarkdownProps = z.infer<typeof MarkdownSchema>;
