import type { EvaluationContext } from "./evaluator";
import { evaluate, isReactiveAssign, readBinding } from "./evaluator";
import type { Store } from "./store";

export interface StateField<T = unknown> {
  name: string;
  value: T;
  setValue: (newValue: T) => void;
  isReactive: boolean;
}

export type InferStateFieldValue<T> = T extends StateField<infer U> ? U : T;

export function resolveStateField<T = unknown>(
  name: string,
  bindingValue: unknown,
  store: Store | null,
  evaluationContext: EvaluationContext | null,
  fieldGetter: (fieldName: string) => unknown,
  fieldSetter: (fieldName: string, value: unknown) => void,
): StateField<T> {
  if (isReactiveAssign(bindingValue) && store && evaluationContext) {
    const { target, expr, path } = bindingValue;
    const write = (value: unknown) => {
      const extraScope: Record<string, unknown> = { $value: value };
      const nextValue = evaluate(expr, { ...evaluationContext, extraScope });
      store.set(target, path ? setIn(store.get(target), path, nextValue) : nextValue);
    };
    // A value saved under the field's name before item bindings moves into the item once, after
    // render; null then marks it moved, so the item is the only truth.
    // The bound variable's own entry (a field named after it) is never an old saved value.
    const legacy = path && name !== target ? fieldGetter(name) : undefined;
    const saved = legacy === store.get(target) ? undefined : legacy;
    if (saved != null && store.get(target) != null) {
      queueMicrotask(() => {
        const old = fieldGetter(name);
        if (old == null || store.get(target) == null) return;
        write(old);
        fieldSetter(name, null);
      });
    }
    return {
      name,
      value: (saved != null ? saved : readBinding(bindingValue, (key) => store.get(key))) as T,
      setValue: (value: T) => {
        write(value);
        if (saved != null) fieldSetter(name, null);
      },
      isReactive: true,
    };
  }

  return {
    name,
    value: (fieldGetter(name) ?? bindingValue) as T,
    setValue: (value: T) => fieldSetter(name, value),
    isReactive: false,
  };
}

function setIn(container: unknown, path: (string | number)[], value: unknown): unknown {
  if (!path.length) return value;
  const [key, ...rest] = path;
  const copy: any = Array.isArray(container) ? [...container] : { ...(container as object) };
  copy[key!] = setIn(copy[key!], rest, value);
  return copy;
}
