import {
  resolveStateField,
  type InferStateFieldValue,
  type StateField,
} from "@openuidev/lang-core";
import { formNameGetter, getOpenUIContext, read, type MaybeGetter } from "./context.svelte.js";

/**
 * A component's view of one field: bound to a `$variable` when `value` is a reactive
 * binding, else a form field under `name` (in the enclosing Form, if any).
 * Port of react-lang's useStateField. Pass getters for props so the field follows prop
 * changes (a plain string name is fine); the returned object's `value` is live, and
 * assigning it calls `setValue`, so it can be bound.
 *
 * @example
 * ```ts
 * const field = createStateField(() => props.name, () => props.value);
 * // <input bind:value={field.value} />
 * ```
 */
export function createStateField<T = unknown>(
  name: MaybeGetter<string>,
  value?: () => T,
): StateField<InferStateFieldValue<T>> {
  const ctx = getOpenUIContext();
  const formName = formNameGetter();

  const field = $derived.by(() => {
    // The store and query results are read through lang-core directly: track both snapshots
    void ctx.storeSnapshot;
    void ctx.querySnapshot;
    return resolveStateField<InferStateFieldValue<T>>(
      read(name),
      value?.(),
      ctx.store,
      ctx.evaluationContext,
      (fieldName) => ctx.getFieldValue(formName(), fieldName),
      // componentType undefined: what react-ui's inputs write
      (fieldName, nextValue) => ctx.setFieldValue(formName(), undefined, fieldName, nextValue),
    );
  });

  return {
    get name() {
      return field.name;
    },
    get value() {
      return field.value;
    },
    // Writing value is setValue, so `bind:value={field.value}` works
    set value(next) {
      field.setValue(next);
    },
    setValue: (next) => field.setValue(next),
    get isReactive() {
      return field.isReactive;
    },
  };
}
