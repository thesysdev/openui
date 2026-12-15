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
    const bound = readBinding(bindingValue, (key) => store.get(key));
    // A value saved before item bindings sits under the field's name: show it until the item is set.
    const saved = path ? fieldGetter(name) : undefined;
    const unset = bound == null || bound === "" || bound === false;
    return {
      name,
      value: (saved !== undefined && unset ? saved : bound) as T,
      setValue: (value: T) => {
        const extraScope: Record<string, unknown> = { $value: value };
        const nextValue = evaluate(expr, { ...evaluationContext, extraScope });
        store.set(target, path ? setIn(store.get(target), path, nextValue) : nextValue);
        if (saved !== undefined) fieldSetter(name, value);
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
