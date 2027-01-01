/**
 * Entry point for the OpenUI CLI spec generator.
 *
 * `npm run generate` runs `openui generate src/library.ts --spec`, which
 * bundles this file and reads the `library` + `promptOptions` exports to
 * write `src/generated/spec.json`.
 */
export { library, promptOptions } from "@openuidev/intelligent-ui-library";
