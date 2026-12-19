/**
 * `@openuidev/devtools/standalone`: mounts the widget in apps without React (Vue, Svelte,
 * Angular). Imports no React: the CDN file it fetches brings its own. vue-lang and svelte-lang
 * call it from their development auto-mount.
 */
import type { OpenUIDevtoolsProps, OpenUIDevtoolsWidgetProps } from "./types";
import { browserBundleUrl, isDevtoolsEnabled } from "./url";

export type { ColorMode, DevtoolsPosition, OpenUIDevtoolsProps } from "./types";

type StandaloneModule = {
  mountOpenUIDevtoolsStandalone: (props?: OpenUIDevtoolsWidgetProps) => () => void;
};

/**
 * Fetches the standalone CDN build and mounts the Inspect drawer on `document.body`. Off in
 * production builds unless `enabled` is true. Returns a function that unmounts it.
 */
export function mountOpenUIDevtoolsStandalone(opts: OpenUIDevtoolsProps = {}): () => void {
  const { version, enabled, ...widgetProps } = opts;
  if (!isDevtoolsEnabled(enabled)) return () => {};
  const url = browserBundleUrl(version, "devtools.standalone.js");
  if (url === null) return () => {};

  let cancelled = false;
  let unmount = () => {
    cancelled = true;
  };
  (import(/* webpackIgnore: true */ /* @vite-ignore */ url) as Promise<StandaloneModule>)
    .then((devtools) => {
      if (!cancelled) unmount = devtools.mountOpenUIDevtoolsStandalone({ ...widgetProps, enabled });
    })
    .catch(() => {
      // Never let a CDN / mount failure break the host app.
    });
  return () => unmount();
}

const AUTO_MOUNT_FLAG = Symbol.for("openui.devtools.autoMount");

/**
 * @internal The development auto-mount of vue-lang and svelte-lang: once per JS realm (shared
 * with react-lang's), after the current task, never on the server. A manually mounted widget wins.
 */
export function autoMountOpenUIDevtools(): void {
  const flags = globalThis as { [key: symbol]: boolean | undefined };
  if (flags[AUTO_MOUNT_FLAG]) return;
  flags[AUTO_MOUNT_FLAG] = true;
  void Promise.resolve().then(() => {
    if (typeof document === "undefined") return;
    // Pin major 0 so a protocol-breaking release ships as @1 instead of taking every app down.
    mountOpenUIDevtoolsStandalone({ version: "0", __autoMounted: true });
  });
}
