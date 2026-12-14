import { z } from "zod/v4";

export const liveSchema = z.object({ field: z.string().optional() });
