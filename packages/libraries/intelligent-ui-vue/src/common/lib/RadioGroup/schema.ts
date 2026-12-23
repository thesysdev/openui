import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import { choice } from "../options";
import { rulesSchema } from "../schemas";

export const RadioGroupSchema = z.object({
  value: reactive(z.string().optional()),
  options: z.array(choice),
  label: z.string().optional(),
  variant: z.enum(["list", "pills", "cards"]).optional(),
  rules: rulesSchema.optional(),
});
export type RadioGroupProps = z.infer<typeof RadioGroupSchema>;
