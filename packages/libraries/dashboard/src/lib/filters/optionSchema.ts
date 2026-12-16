import { z } from "zod/v4";
export const optionSchema = z.object({ value: z.string(), label: z.string().optional() });

/** Options that may be loaded: a loaded list can sit beside fixed ones ([all, loaded]), read as one list. */
export const loadedOptionsSchema = z.array(z.union([optionSchema, z.array(optionSchema)]));
