import { reactive } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";

export const TimerSchema = z.object({
  seconds: reactive(z.number().optional()),
  label: z.string().optional(),
});

export type TimerProps = z.infer<typeof TimerSchema>;
