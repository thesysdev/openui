import { InjectionToken, type Signal } from "@angular/core";
import type { OpenUiContextValue } from "./context";

export const OPENUI_CONTEXT = new InjectionToken<OpenUiContextValue>("OPENUI_CONTEXT");
/** The enclosing Form's name. A signal: a streamed name grows without recreating fields. */
export const OPENUI_FORM_NAME = new InjectionToken<Signal<string | undefined>>("OPENUI_FORM_NAME");
