import { z } from "zod/v4";
import { buttonSchema } from "./button.schema.ts";
import { inputSchema } from "./input.schema.ts";
import { selectSchema } from "./select.schema.ts";
import { textareaSchema } from "./textarea.schema.ts";

export const formSchema = z.object({
  name: z.string(),
  fields: z.array(z.union([inputSchema, selectSchema, textareaSchema])),
  buttons: z.array(buttonSchema),
});

export const formSpec = {
  name: "Form",
  description:
    "A form with input fields and its buttons. The name identifies the form in the submitted data.",
  props: formSchema,
};
