import { reactive } from "@openuidev/angular-lang";
import { z } from "zod/v4";
import { rulesSchema } from "./rules.ts";

export const textareaSchema = z.object({
  name: z.string(),
  label: z.string(),
  placeholder: z.string().optional(),
  rules: rulesSchema,
  value: reactive(z.string().optional()),
});

export const textareaSpec = {
  name: "Textarea",
  description: "A multi-line text field inside a Form.",
  props: textareaSchema,
};
