import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import { rulesSchema } from "../schemas";

export const DatePickerSchema = z.object({
  value: reactive(z.string().optional()),
  label: z.string().optional(),
  min: z.string().optional(),
  max: z.string().optional(),
  rules: rulesSchema.optional(),
});
export type DatePickerProps = z.infer<typeof DatePickerSchema>;
