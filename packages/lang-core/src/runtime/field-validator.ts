/** Ported from react-lang 1.2.0 hooks/useFormValidation.ts:20-107. */
import { validate, type ParsedRule } from "../utils/validation";

/** A form's field errors by field name. */
export type FieldErrors = Record<string, string | undefined>;

/** Where a framework keeps the errors: read the current value, replace it (or update it). */
export interface FieldErrorsCell {
  get(): FieldErrors;
  update(next: FieldErrors | ((prev: FieldErrors) => FieldErrors)): void;
}

/** Validation for one form; the errors live in the framework's own cell. */
export interface FieldValidator {
  getFieldError(name: string): string | undefined;
  validateField(name: string, value: unknown, rules: ParsedRule[]): boolean;
  registerField(name: string, rules: ParsedRule[], getValue: () => unknown): void;
  unregisterField(name: string): void;
  validateForm(): boolean;
  clearFieldError(name: string): void;
}

interface FieldRegistration {
  rules: ParsedRule[];
  getValue: () => unknown;
}

export function createFieldValidator(cell: FieldErrorsCell): FieldValidator {
  const fields: Record<string, FieldRegistration> = {};

  return {
    getFieldError: (name) => cell.get()[name],

    validateField(name, value, rules) {
      const error = validate(value, rules);
      cell.update((prev) => {
        if (prev[name] === error) return prev;
        return { ...prev, [name]: error };
      });
      return !error;
    },

    registerField(name, rules, getValue) {
      fields[name] = { rules, getValue };
    },

    unregisterField(name) {
      delete fields[name];
    },

    validateForm() {
      let allValid = true;
      const newErrors: FieldErrors = {};

      for (const [name, reg] of Object.entries(fields)) {
        let value = reg.getValue();
        // Normalize: form state stores { value, componentType }; extract actual value if needed
        if (
          value != null &&
          typeof value === "object" &&
          "value" in value &&
          "componentType" in value
        ) {
          value = (value as { value: unknown }).value;
        }
        const error = validate(value, reg.rules);
        newErrors[name] = error;
        if (error) allValid = false;
      }

      cell.update(newErrors);
      return allValid;
    },

    clearFieldError(name) {
      cell.update((prev) => {
        if (prev[name] === undefined) return prev;
        return { ...prev, [name]: undefined };
      });
    },
  };
}
