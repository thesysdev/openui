import { markReactive, type StateField } from "@openuidev/lang-core";
import type { z } from "zod/v4";

/**
 * Mark a schema prop as reactive so evaluation keeps its `$binding` (react-lang `reactive()`).
 * The widened type carries the value shape into `injectStateField()`.
 */
export function reactive<T extends z.ZodType>(schema: T): z.ZodType<StateField<z.infer<T>>> {
  markReactive(schema);
  return schema as unknown as z.ZodType<StateField<z.infer<T>>>;
}
