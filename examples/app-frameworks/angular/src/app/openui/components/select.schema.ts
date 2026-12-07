import { reactive } from "@openuidev/angular-lang";
import { z } from "zod/v4";
import { rulesSchema } from "./rules.ts";

export const selectSchema = z.object({
  name: z.string(),
  label: z.string(),
  options: z.array(z.string()),
  placeholder: z.string().optional(),
  rules: rulesSchema,
  value: reactive(z.string().optional()),
});

export const selectSpec = {
  name: "Select",
  description: "A dropdown to pick one of the options, inside a Form.",
  props: selectSchema,
};
