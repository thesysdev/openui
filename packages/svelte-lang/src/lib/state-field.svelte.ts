import {
  resolveStateField,
  type InferStateFieldValue,
  type StateField,
} from "@openuidev/lang-core";
import { getFormName, getOpenUIContext, read, type MaybeGetter } from "./context.svelte.js";

/**
 * A component's view of one field: bound to a `$variable` when `value` is a reactive
 * binding, else a form field under `name` (in the enclosing Form, if any).
 * Port of react-lang's useStateField. Pass getters for props so the field follows prop
 * changes (a plain string name is fine); the returned object's `value` is live.
 *
 * @example
 * ```ts
 * const field = useStateField(() => props.name, () => props.value);
 * // <input value={field.value ?? ""} oninput={(e) => field.setValue(e.currentTarget.value)} />
 * ```
 */
export function useStateField<T = unknown>(
  name: MaybeGetter<string>,
  value?: () => T,
): StateField<InferStateFieldValue<T>> {
  const ctx = getOpenUIContext();
  const formName = getFormName();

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
      // componentType undefined: what react-ui's inputs write (CONTRACT section 5)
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
    setValue: (next) => field.setValue(next),
    get isReactive() {
      return field.isReactive;
    },
  };
}
