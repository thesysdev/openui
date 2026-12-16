import { assertInInjectionContext, isDevMode } from "@angular/core";

/**
 * In development, throws Angular's NG0203 naming `fn` when called outside an injection context
 * (a constructor, a field initializer, or `runInInjectionContext`).
 */
export function assertInjectionContext(fn: (...args: never[]) => unknown): void {
  if (isDevMode()) assertInInjectionContext(fn);
}
