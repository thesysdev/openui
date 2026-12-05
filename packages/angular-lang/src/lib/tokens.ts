import { InjectionToken, untracked, type Signal, type StaticProvider } from "@angular/core";
import type { OpenUiContextValue } from "./context";

export const OPENUI_CONTEXT = new InjectionToken<OpenUiContextValue>("OPENUI_CONTEXT");
/** The enclosing Form's name when the component is created, as 0.4. */
export const OPENUI_FORM_NAME = new InjectionToken<string | undefined>("OPENUI_FORM_NAME");

/** Internal: the enclosing Form's name as a signal (a streamed name grows without recreating fields). */
export interface LiveFormName {
  name: Signal<string | undefined>;
  /** The values this provider handed out as `OPENUI_FORM_NAME`, to tell them from an app's own. */
  issued: Set<string | undefined>;
}
export const OPENUI_LIVE_FORM_NAME = new InjectionToken<LiveFormName>("OPENUI_LIVE_FORM_NAME");

/**
 * Provides `OPENUI_FORM_NAME` from the nearest live name (its value at injection time). Provide it
 * with `OPENUI_LIVE_FORM_NAME` in the same injector.
 */
export const FORM_NAME_FROM_LIVE: StaticProvider = {
  provide: OPENUI_FORM_NAME,
  useFactory: (live: LiveFormName) => {
    const value = untracked(live.name);
    live.issued.add(value);
    return value;
  },
  deps: [OPENUI_LIVE_FORM_NAME],
};
