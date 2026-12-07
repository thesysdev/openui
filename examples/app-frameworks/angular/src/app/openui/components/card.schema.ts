import { z } from "zod/v4";
import { buttonSchema } from "./button.schema.ts";
import { calloutSchema } from "./callout.schema.ts";
import { chartSchema } from "./chart.schema.ts";
import { formSchema } from "./form.schema.ts";
import { rowSchema } from "./row.schema.ts";
import { statSchema } from "./stat.schema.ts";
import { tableSchema } from "./table.schema.ts";
import { textContentSchema } from "./text-content.schema.ts";

// Card and Row hold each other, so `children` is a getter (zod's recursive schema pattern).
export const cardSchema = z.object({
  title: z.string(),
  get children() {
    return z.array(
      z.union([
        textContentSchema,
        calloutSchema,
        statSchema,
        tableSchema,
        chartSchema,
        formSchema,
        buttonSchema,
        rowSchema,
      ]),
    );
  },
  description: z.string().optional(),
});

export const cardSpec = {
  name: "Card",
  description:
    "A titled card that groups related content, with an optional description under the title.",
  props: cardSchema,
};
