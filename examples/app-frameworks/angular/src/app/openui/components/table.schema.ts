import { z } from "zod/v4";

export const tableSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.union([z.string(), z.number()]))),
  caption: z.string().optional(),
});

export const tableSpec = {
  name: "Table",
  description: "A data table. Every row has one cell per column.",
  props: tableSchema,
};
