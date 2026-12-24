declare const process: { env: { NODE_ENV?: string } } | undefined;

/**
 * Loads the OpenUI Inspect drawer (`@openuidev/devtools/standalone`, which brings its own React).
 * Call in dev mode only. Not in test runners (NODE_ENV "test"), as react-lang.
 */
export function autoMountDevtools(): void {
  if (typeof process !== "undefined" && process.env.NODE_ENV === "test") return;
  import("@openuidev/devtools/standalone")
    .then(({ autoMountOpenUIDevtools }) => autoMountOpenUIDevtools())
    .catch(() => {
      // Never let a devtools loading failure break the host app.
    });
}
