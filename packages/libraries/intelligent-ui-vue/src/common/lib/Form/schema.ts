import { z } from "zod/v4";
import { children } from "../schemas";

export const FormSchema = z.object({
  children: z.union([children, z.string()]),
  fields: children.optional(),
});

export type FormProps = z.infer<typeof FormSchema>;
