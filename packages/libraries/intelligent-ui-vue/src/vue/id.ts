import { getCurrentInstance, useId, type App } from "vue";

const apps = new WeakMap<App, number>();
let count = 0;

/** Whether this component takes over HTML from the server. It must then draw the same thing first. */
export const isHydrating = () => !!getCurrentInstance()?.vnode.el;

/**
 * An id of the component's own. Vue's `useId` counts from "v-0" in every app, so two apps on one
 * page would share the ids of their fields, and the class their themes are scoped to. Here an app
 * adds its number, except on a server and while its HTML is taken over, where both sides must
 * agree: apps rendered on a server into one page need their own `app.config.idPrefix`, as Vue asks.
 */
export function useUniqueId(): string {
  const id = useId();
  const app = getCurrentInstance()?.appContext.app;
  if (typeof window === "undefined" || !app || isHydrating()) return id;
  let number = apps.get(app);
  if (number === undefined) apps.set(app, (number = ++count));
  return `${id}-a${number}`;
}
