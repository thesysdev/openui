import type { ParsedRule } from "@openuidev/lang-core";
import { createFieldValidator, type FieldErrors } from "@openuidev/lang-core/runtime";
import { createContext, useContext, useMemo, useRef, useState } from "react";

export interface FormValidationContextValue {
  errors: Record<string, string | undefined>;
  getFieldError: (name: string) => string | undefined;
  validateField: (name: string, value: unknown, rules: ParsedRule[]) => boolean;
  registerField: (name: string, rules: ParsedRule[], getValue: () => unknown) => void;
  unregisterField: (name: string) => void;
  validateForm: () => boolean;
  clearFieldError: (name: string) => void;
}

export const FormValidationContext = createContext<FormValidationContextValue | null>(null);

export function useFormValidation(): FormValidationContextValue | null {
  return useContext(FormValidationContext);
}

export function useCreateFormValidation(): FormValidationContextValue {
  const [errors, setErrors] = useState<FieldErrors>({});
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const [validator] = useState(() =>
    createFieldValidator({ get: () => errorsRef.current, update: setErrors }),
  );

  return useMemo<FormValidationContextValue>(
    () => ({
      errors,
      getFieldError: validator.getFieldError,
      validateField: validator.validateField,
      registerField: validator.registerField,
      unregisterField: validator.unregisterField,
      validateForm: validator.validateForm,
      clearFieldError: validator.clearFieldError,
    }),
    [errors, validator],
  );
}
