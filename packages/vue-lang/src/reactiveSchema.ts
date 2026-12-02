import { markReactive, type StateField } from "@openuidev/lang-core";
import type { z } from "zod/v4";

/**
 * Mark a schema prop as reactive so runtime evaluation keeps `$bindings` (read them with
 * `useStateField`). The widened return type carries the bound value's shape.
 */
export function reactive<T extends z.ZodType>(schema: T): z.ZodType<StateField<z.infer<T>>> {
  markReactive(schema);
  return schema as unknown as z.ZodType<StateField<z.infer<T>>>;
}
