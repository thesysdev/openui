import {
  createFieldValidator,
  type FieldErrors,
  type FieldValidator,
} from "@openuidev/lang-core/runtime";
import type { InjectionKey } from "vue";
import { inject, provide, reactive } from "vue";

// ─── Form validation context ───

export interface FormValidationContextValue extends FieldValidator {
  /** The current field errors by name: one reactive object (reading it in a render tracks it). */
  readonly errors: FieldErrors;
}

const FORM_VALIDATION_CONTEXT_KEY: InjectionKey<FormValidationContextValue> =
  Symbol("openui-form-validation");

/**
 * Create a form validation instance: lang-core's field validator with its errors in a Vue ref.
 *
 * Call this in the Form component's `setup` and then
 * provide the result via `provideFormValidation()`.
 */
export function createFormValidation(): FormValidationContextValue {
  // The validator replaces its record on every change; `errors` is one reactive object kept equal
  // to it, so `const { errors } = useFormValidation()` stays current (as in 0.4).
  let record: FieldErrors = {};
  const errors = reactive<FieldErrors>({});
  const validator = createFieldValidator({
    get: () => record,
    update: (next) => {
      record = typeof next === "function" ? next(record) : next;
      for (const name of Object.keys(errors)) {
        if (!Object.prototype.hasOwnProperty.call(record, name)) delete errors[name];
      }
      for (const name of Object.keys(record)) {
        if (errors[name] !== record[name]) errors[name] = record[name];
      }
    },
  });
  // Read the reactive mirror, so a render that calls getFieldError re-renders when it changes.
  return { ...validator, getFieldError: (name) => errors[name], errors };
}

/**
 * Get the form validation context set by the nearest parent Form component.
 * Returns null if not inside a Form with validation.
 */
export function useFormValidation(): FormValidationContextValue | null {
  return inject(FORM_VALIDATION_CONTEXT_KEY, null);
}

/**
 * Provide a FormValidationContextValue to child components.
 */
export function provideFormValidation(value: FormValidationContextValue): void {
  provide(FORM_VALIDATION_CONTEXT_KEY, value);
}
