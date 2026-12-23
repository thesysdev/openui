import { definitions } from "../../common/lib/definitions";
import { library } from "../../index";

const built = new Set(Object.keys(library.components));
const known = new Set<string>(Object.values(definitions).map((definition) => definition.name));
/** Whether a program uses only components this library has so far. */
export const isBuilt = (source: string) =>
  [...source.replace(/"(\\.|[^"\\])*"/g, '""').matchAll(/(?<![@\w])([A-Z]\w*)\s*\(/g)].every(
    ([, name]) => built.has(name) || !known.has(name),
  );
