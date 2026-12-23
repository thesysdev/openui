import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import { rulesSchema } from "../schemas";

export const CheckboxSchema = z.object({
  checked: reactive(z.boolean().optional()),
  label: z.string(),
  lineThrough: z.boolean().optional(),
  rules: rulesSchema.optional(),
});
export type CheckboxProps = z.infer<typeof CheckboxSchema>;
