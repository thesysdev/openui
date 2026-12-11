declare const process: { env: { NODE_ENV?: string } };

// A development build of the app. Vite (dev server and build) and other bundlers replace
// process.env.NODE_ENV in this package's code, as Vue's own builds expect; a `typeof process`
// check is not replaced and is false in the browser. Nothing replaced it: treated as production.
// (import.meta.env.DEV is not used: this package's own Vite build fixes it to false.)
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}
