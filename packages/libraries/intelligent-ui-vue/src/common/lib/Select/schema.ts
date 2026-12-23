import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import { options } from "../options";
import { rulesSchema } from "../schemas";

export const SelectSchema = z.object({
  value: reactive(z.string().optional()),
  options,
  label: z.string().optional(),
  placeholder: z.string().optional(),
  rules: rulesSchema.optional(),
});
export type SelectProps = z.infer<typeof SelectSchema>;
