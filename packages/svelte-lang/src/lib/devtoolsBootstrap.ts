/**
 * Auto-mounts the OpenUI Inspect drawer in development, as react-lang does. The app's bundler
 * replaces process.env.NODE_ENV, so production builds drop this import and never load
 * `@openuidev/devtools`.
 */
declare const process: { env: { NODE_ENV?: string } };

try {
  // Strict "development" keeps it out of test runners (NODE_ENV "test").
  if (process.env.NODE_ENV === "development") {
    import("@openuidev/devtools/standalone")
      .then(({ autoMountOpenUIDevtools }) => autoMountOpenUIDevtools())
      .catch(() => {
        // Never let a devtools loading failure break the host app.
      });
  }
} catch {
  // Nothing replaced process.env.NODE_ENV and there is no process: no auto-mount.
}

export {};
