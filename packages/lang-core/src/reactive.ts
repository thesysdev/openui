// ─────────────────────────────────────────────────────────────────────────────
// Reactive schema marker — shared between lang-core (introspection) and
// framework adapters (runtime binding).
// ─────────────────────────────────────────────────────────────────────────────

import type { z } from "zod/v4";
import type { StateField } from "./runtime/state-field";

/** WeakSet tracks reactive schemas without mutating the schema objects. */
const reactiveSchemas = new WeakSet<object>();

/** Mark a schema as reactive. Called by framework adapters' reactive() function. */
export function markReactive(schema: object): void {
  reactiveSchemas.add(schema);
}

/** Check if a schema was marked reactive. Used by Zod introspection for $binding<> prefix. */
export function isReactiveSchema(schema: unknown): boolean {
  return typeof schema === "object" && schema !== null && reactiveSchemas.has(schema as object);
}

/**
 * Mark a schema prop as reactive so runtime evaluation keeps its `$binding`. The widened return
 * type carries the bound value's shape into a port's state-field helper. Exported from
 * `@openuidev/lang-core/runtime` for ports.
 */
export function reactive<T extends z.ZodType>(schema: T): z.ZodType<StateField<z.infer<T>>> {
  markReactive(schema);
  return schema as unknown as z.ZodType<StateField<z.infer<T>>>;
}
