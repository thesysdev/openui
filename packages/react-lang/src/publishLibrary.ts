import { publishedLibrary } from "@openuidev/lang-core/runtime";
import type { Library } from "./library";

export { DEVTOOLS_LIBRARIES_KEY, libraryKey } from "@openuidev/lang-core/runtime";

/** react-lang's own kind; other frameworks publish `openui:library`. */
export const LIBRARY_EVENT_KIND = "react-lang:library";

export type LibraryRegistry = Record<string, Library>;

/** Dev-only: publish the library (and every library derived with `extend`) for devtools. */
export function publishReactLibrary<L extends Library<any>>(library: L): L {
  return publishedLibrary(library, LIBRARY_EVENT_KIND);
}
