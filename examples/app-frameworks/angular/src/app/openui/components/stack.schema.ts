import { z } from "zod/v4";
import { buttonSchema } from "./button.schema.ts";
import { calloutSchema } from "./callout.schema.ts";
import { cardSchema } from "./card.schema.ts";
import { chartSchema } from "./chart.schema.ts";
import { formSchema } from "./form.schema.ts";
import { rowSchema } from "./row.schema.ts";
import { statSchema } from "./stat.schema.ts";
import { tableSchema } from "./table.schema.ts";
import { textContentSchema } from "./text-content.schema.ts";

export const stackSchema = z.object({
  children: z.array(
    z.union([
      cardSchema,
      rowSchema,
      textContentSchema,
      calloutSchema,
      statSchema,
      tableSchema,
      chartSchema,
      formSchema,
      buttonSchema,
    ]),
  ),
  gap: z.enum(["sm", "md", "lg"]).optional(),
});

export const stackSpec = {
  name: "Stack",
  description: "Vertical layout. Use as the root of every response. gap: sm, md (default) or lg.",
  props: stackSchema,
};
