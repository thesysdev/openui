import { z } from "zod/v4";

export const chartSchema = z.object({
  type: z.enum(["bar", "line", "area", "pie"]),
  labels: z.array(z.string()),
  series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })),
  title: z.string().optional(),
});

export const chartSpec = {
  name: "Chart",
  description:
    "A chart. bar compares categories, line and area show trends, pie shows parts of a whole (one series). Each series has one value per label.",
  props: chartSchema,
};
