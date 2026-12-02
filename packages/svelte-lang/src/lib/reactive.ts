import type { StateField } from "@openuidev/lang-core";
import { markReactive } from "@openuidev/lang-core";
import type { z } from "zod/v4";

/**
 * Mark a schema prop as reactive so runtime evaluation keeps `$bindings`.
 *
 * The widened return type carries the value shape into `useStateField()`.
 * The bound value itself is resolved at render time.
 */
export function reactive<T extends z.ZodType>(schema: T): z.ZodType<StateField<z.infer<T>>> {
  markReactive(schema);
  return schema as unknown as z.ZodType<StateField<z.infer<T>>>;
}
