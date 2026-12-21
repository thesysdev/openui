import { reactive } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { loadedOptionsSchema } from "../optionSchema";

export const multiSelectFilterPropsSchema = z.object({
  value: reactive(z.array(z.string())),
  options: loadedOptionsSchema,
  label: z.string(),
});
export type MultiSelectFilterSchemaProps = z.infer<typeof multiSelectFilterPropsSchema>;
