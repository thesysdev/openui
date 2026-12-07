import { z } from "zod/v4";
import { buttonSchema } from "./button.schema.ts";
import { calloutSchema } from "./callout.schema.ts";
import { cardSchema } from "./card.schema.ts";
import { statSchema } from "./stat.schema.ts";

// Row and Card hold each other, so `children` is a getter (zod's recursive schema pattern).
export const rowSchema = z.object({
  get children() {
    return z.array(z.union([statSchema, buttonSchema, cardSchema, calloutSchema]));
  },
});

export const rowSpec = {
  name: "Row",
  description:
    "Horizontal layout that wraps on small screens. Use it to place Stat tiles, Buttons or Cards side by side.",
  props: rowSchema,
};
