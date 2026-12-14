import { reactive } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { loadedOptionsSchema } from "../optionSchema";

export const selectFilterPropsSchema = z.object({
  value: reactive(z.string()),
  options: loadedOptionsSchema,
  label: z.string(),
});
export type SelectFilterSchemaProps = z.infer<typeof selectFilterPropsSchema>;
