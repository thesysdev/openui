import { inject, InjectionToken, signal, type Provider, type WritableSignal } from "@angular/core";
import { assertInjectionContext } from "./assert-injection-context";
import { FORM_NAME_FROM_LIVE, OPENUI_LIVE_FORM_NAME, type LiveFormName } from "./tokens";
import {
  createFormValidation,
  OPENUI_FORM_VALIDATION,
  type FormValidationContextValue,
} from "./validation";

/** What a Form component provides to its fields: its name and validation. */
export interface OpenUiForm {
  name: WritableSignal<string | undefined>;
  validation: FormValidationContextValue;
}

export const OPENUI_FORM = new InjectionToken<OpenUiForm>("OPENUI_FORM");

/**
 * Providers for a Form component (react-ui Form: FormNameContext + FormValidationContext).
 * The component sets `injectOpenUiForm().name` from its props.
 */
export function provideOpenUiForm(): Provider[] {
  return [
    {
      provide: OPENUI_FORM,
      useFactory: (): OpenUiForm => ({
        name: signal(undefined),
        validation: createFormValidation(),
      }),
    },
    {
      provide: OPENUI_LIVE_FORM_NAME,
      useFactory: (): LiveFormName => ({
        name: inject(OPENUI_FORM).name.asReadonly(),
        issued: new Set(),
      }),
    },
    FORM_NAME_FROM_LIVE,
    { provide: OPENUI_FORM_VALIDATION, useFactory: () => inject(OPENUI_FORM).validation },
  ];
}

export function injectOpenUiForm(): OpenUiForm {
  assertInjectionContext(injectOpenUiForm);
  return inject(OPENUI_FORM);
}
