import { OpenUIClient } from "@openuidev/server";
import { defineTool } from "eve/tools";
import { z } from "zod";

// Gateway web search from @openuidev/server. Searches use credits, also with BYOK.
const { web_search } = new OpenUIClient().search.tools();

export default defineTool({
  description: web_search.description,
  inputSchema: z.object({
    query: z.string().trim().min(1).describe("What to search for."),
  }),
  outputSchema: z.string(),
  execute: ({ query }) => web_search.execute({ query }),
});
