import type { ParsedRule } from "@openuidev/lang-core";
import { createFieldValidator, type FieldErrors } from "@openuidev/lang-core/runtime";
import { getContext, setContext } from "svelte";

// ─── Form validation context ───

export interface FormValidationContextValue {
  /** The current field errors by name; reading it tracks every change. */
  readonly errors: FieldErrors;
  getFieldError: (name: string) => string | undefined;
  validateField: (name: string, value: unknown, rules: ParsedRule[]) => boolean;
  registerField: (name: string, rules: ParsedRule[], getValue: () => unknown) => void;
  unregisterField: (name: string) => void;
  validateForm: () => boolean;
  clearFieldError: (name: string) => void;
}

const FORM_VALIDATION_CONTEXT_KEY = Symbol("openui-form-validation");

/**
 * Create a form validation instance: lang-core's field validator, with its errors kept in a
 * Svelte `$state` cell so readers re-run when they change.
 *
 * Call this in the Form component's `<script>` block and then
 * provide the result via `setFormValidationContext()`.
 */
export function createFormValidation(): FormValidationContextValue {
  let errors = $state<FieldErrors>({});
  const validator = createFieldValidator({
    get: () => errors,
    update: (next) => {
      if (typeof next !== "function") {
        errors = next;
        return;
      }
      // One field changed: update it in place, as svelte-lang 0.4 did, so an `errors` object
      // read earlier (destructured) follows it.
      const updated = next(errors);
      for (const name of Object.keys(updated)) errors[name] = updated[name];
    },
  });

  return {
    get errors() {
      return errors;
    },
    ...validator,
  };
}

/**
 * Get the form validation context set by the nearest parent Form component.
 * Returns null if not inside a Form with validation.
 */
export function getFormValidation(): FormValidationContextValue | null {
  return getContext<FormValidationContextValue | null>(FORM_VALIDATION_CONTEXT_KEY) ?? null;
}

/**
 * Provide a FormValidationContextValue to child components.
 */
export function setFormValidationContext(value: FormValidationContextValue): void {
  setContext(FORM_VALIDATION_CONTEXT_KEY, value);
}
