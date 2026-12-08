// Eve's runtime module-map loads this file as native ESM, so relative
// imports need an explicit .ts extension.
import { defineTool } from "eve/tools";
import { z } from "zod";
import { executeSearchImages, searchImagesTool } from "../../src/lib/tools/search.ts";

export default defineTool({
  description: searchImagesTool.description,
  inputSchema: z.object({
    query: z.string().trim().min(1).describe("What to search for."),
  }),
  outputSchema: z.string(),
  execute: ({ query }) => executeSearchImages(JSON.stringify({ query })),
});
