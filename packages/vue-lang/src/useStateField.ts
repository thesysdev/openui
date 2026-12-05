import {
  resolveStateField,
  type InferStateFieldValue,
  type StateField,
} from "@openuidev/lang-core";
import { computed, isRef, toValue, type MaybeRefOrGetter, type Ref } from "vue";
import { useFormName, useOpenUI } from "./context.js";

declare const process: { env: { NODE_ENV?: string } };

// A development build of the app. Vite (dev server and build) and other bundlers replace
// process.env.NODE_ENV in this package's code, as Vue's own builds expect; a `typeof process`
// check is not replaced and is false in the browser. Nothing replaced it: treated as production.
// (import.meta.env.DEV is not used: this package's own Vite build fixes it to false.)
function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

/**
 * A component's field: bound to a `$variable` when `value` is a reactive binding (a prop
 * marked with `reactive()`), else a form field under the enclosing Form (react-lang
 * `useStateField`). Pass props as getters or refs so the field follows them (a constant
 * `name` such as "visible" may be a plain string):
 *
 * ```ts
 * const field = useStateField(() => p.props.name, () => p.props.value);
 * field.value; // the current value (tracked)
 * field.setValue("x"); // or field.value = "x", so <input v-model="field.value" /> works
 * ```
 *
 * The returned object's members are live: reading them in a render re-renders on change of
 * the store, query results or the arguments.
 */
export function useStateField<T = unknown>(
  name: MaybeRefOrGetter<string>,
  value?: Ref<T> | (() => T),
): StateField<InferStateFieldValue<T>> {
  // A plain value passed, including one a streamed element does not have yet (undefined), is
  // read once; useStateField(name) alone is a form field.
  if (isDevelopment() && arguments.length > 1 && !isRef(value) && typeof value !== "function") {
    console.warn(
      "[openui] useStateField: pass the value as a getter (() => props.props.value) or a ref; a plain value does not follow prop changes.",
    );
  }
  const ctx = useOpenUI();
  const formName = useFormName();

  const field = computed(() => {
    // A bound field reads the store, and its expression may read query results: track both
    void ctx.epoch.value;
    return resolveStateField<InferStateFieldValue<T>>(
      toValue(name),
      toValue(value as MaybeRefOrGetter<unknown>),
      ctx.store,
      ctx.evaluationContext,
      (fieldName) => ctx.getFieldValue(formName?.value, fieldName),
      (fieldName, nextValue) => ctx.setFieldValue(formName?.value, undefined, fieldName, nextValue),
    );
  });

  return {
    get name() {
      return field.value.name;
    },
    get value() {
      return field.value.value;
    },
    // Writing value is setValue, so `v-model="field.value"` works
    set value(next) {
      field.value.setValue(next);
    },
    get isReactive() {
      return field.value.isReactive;
    },
    setValue: (next) => field.value.setValue(next),
  };
}
