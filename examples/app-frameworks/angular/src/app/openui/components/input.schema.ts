import { reactive } from "@openuidev/angular-lang";
import { z } from "zod/v4";
import { rulesSchema } from "./rules.ts";

export const inputSchema = z.object({
  name: z.string(),
  label: z.string(),
  placeholder: z.string().optional(),
  type: z.enum(["text", "email", "number", "password", "url"]).optional(),
  rules: rulesSchema,
  value: reactive(z.string().optional()),
});

export const inputSpec = {
  name: "Input",
  description: "A single-line text field inside a Form.",
  props: inputSchema,
};
