import { z } from "zod/v4";

// In a .ts file so the tests, checked by tsc, can import them
export const titleSchema = z.object({ text: z.string(), tone: z.string().optional() });
export const stackSchema = z.object({ children: z.array(z.unknown()).optional() });
