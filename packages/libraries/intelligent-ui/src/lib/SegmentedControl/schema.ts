import { action, reactive } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { options } from "../controls";

export const SegmentedControlSchema = z.object({
  value: reactive(z.string()),
  options,
  block: z.boolean().optional(),
  onChange: action().optional(),
  label: z.string().optional(),
});

export type SegmentedControlProps = z.infer<typeof SegmentedControlSchema>;
