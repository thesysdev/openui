import { action } from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import { options } from "../options";

export const SegmentedControlSchema = z.object({
  value: reactive(z.string()),
  options,
  block: z.boolean().optional(),
  onChange: action().optional(),
  label: z.string().optional(),
});

export type SegmentedControlProps = z.infer<typeof SegmentedControlSchema>;
