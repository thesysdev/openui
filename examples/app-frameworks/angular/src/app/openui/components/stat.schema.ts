import { z } from "zod/v4";

export const statSchema = z.object({
  label: z.string(),
  value: z.string(),
  change: z.string().optional(),
  trend: z.enum(["up", "down", "neutral"]).optional(),
});

export const statSpec = {
  name: "Stat",
  description:
    'A KPI tile: a label, a big value, and an optional change such as "+12%" with its trend.',
  props: statSchema,
};
