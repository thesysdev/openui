import { inject, InjectionToken, signal, type Provider, type WritableSignal } from "@angular/core";
import type { ParsedRule } from "@openuidev/lang-core";
import { createFieldValidator, type FieldErrors } from "@openuidev/lang-core/runtime";
import { assertInjectionContext } from "./assert-injection-context";

/** A form's validation (react-lang FormValidationContextValue); the errors are a signal. */
export interface FormValidationContextValue {
  errors: WritableSignal<FieldErrors>;
  getFieldError: (name: string) => string | undefined;
  validateField: (name: string, value: unknown, rules: ParsedRule[]) => boolean;
  registerField: (name: string, rules: ParsedRule[], getValue: () => unknown) => void;
  unregisterField: (name: string) => void;
  validateForm: () => boolean;
  clearFieldError: (name: string) => void;
}

export const OPENUI_FORM_VALIDATION = new InjectionToken<FormValidationContextValue | null>(
  "OPENUI_FORM_VALIDATION",
);

/** react-lang useCreateFormValidation: lang-core's field validator over a signal. */
export function createFormValidation(): FormValidationContextValue {
  const errors = signal<FieldErrors>({});
  const validator = createFieldValidator({
    get: () => errors(),
    update: (next) => (typeof next === "function" ? errors.update(next) : errors.set(next)),
  });
  return { errors, ...validator };
}

export function provideFormValidation(value: FormValidationContextValue): Provider[] {
  return [{ provide: OPENUI_FORM_VALIDATION, useValue: value }];
}

export function injectFormValidation(): FormValidationContextValue | null {
  assertInjectionContext(injectFormValidation);
  return inject(OPENUI_FORM_VALIDATION, { optional: true }) ?? null;
}
