/** Ported from react-lang 1.2.0 hooks/useOpenUIState.ts:107-120. */
import type { Library, LibraryJSONSchema } from "../../library";
import type { RuntimeFunction } from "../evaluator";

/** Library functions: the schema's entries plus each `fn`, for the evaluator. */
export function libraryFunctions(
  schema: LibraryJSONSchema,
  functions: Library["functions"],
): Record<string, RuntimeFunction> {
  return Object.fromEntries(
    Object.entries(schema.functions ?? {}).flatMap(([name, s]) => {
      // A hand-built library may list a function in its schema without an implementation
      const fn = functions?.[name]?.fn;
      return fn ? [[name, { ...s, fn }]] : [];
    }),
  );
}
