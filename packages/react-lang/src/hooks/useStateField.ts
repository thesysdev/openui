import {
  resolveStateField,
  type InferStateFieldValue,
  type StateField,
} from "@openuidev/lang-core";
import { useEffect, useRef } from "react";
import { useFormName, useOpenUI } from "../context";

/**
 * @param defaultValue  The value the field shows while it has none. It is the returned `value`
 *   until the field is set, and the form state of an action includes it while the field is
 *   mounted. It is not written to the store. It is ignored when `value` is given: a literal
 *   value takes its place, and a field bound to a `$variable` takes the variable's value.
 */
export function useStateField<T = unknown>(
  name: string,
  value?: T,
  defaultValue?: InferStateFieldValue<T>,
): StateField<InferStateFieldValue<T>> {
  const ctx = useOpenUI();
  const formName = useFormName();

  const field = resolveStateField<InferStateFieldValue<T>>(
    name,
    value,
    ctx.store ?? null,
    ctx.evaluationContext ?? null,
    (fieldName) => ctx.getFieldValue(formName, fieldName),
    (fieldName, nextValue) => ctx.setFieldValue(formName, undefined, fieldName, nextValue),
  );

  // A literal value is what the field shows until it is set, so the default is not sent
  const shownDefault = value == null ? defaultValue : undefined;
  const defaultRef = useRef(shownDefault);
  defaultRef.current = shownDefault;
  const { registerFieldDefault } = ctx;
  const { isReactive } = field;
  useEffect(() => {
    // A $variable holds a bound field's value, so the form state has nothing to add
    if (isReactive) return undefined;
    return registerFieldDefault(formName, name, () => defaultRef.current);
  }, [formName, name, registerFieldDefault, isReactive]);

  // A bound field gets no default: its value is the $variable's, and validation must see that
  if (field.isReactive || defaultValue == null) return field;
  return { ...field, value: field.value ?? (defaultValue as InferStateFieldValue<T>) };
}
