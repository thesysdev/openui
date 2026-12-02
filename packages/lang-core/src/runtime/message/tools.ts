/** Ported from react-lang 1.2.0 Renderer.tsx:276-302. */
import { extractToolResult, type McpClientLike } from "../mcp";
import type { ToolProvider } from "../queryManager";
import { ToolNotFoundError } from "../toolProvider";

/**
 * What an app passes as a message's tool provider:
 * - a function map: `{ tool_name: async (args) => result }`
 * - an MCP client: any object with `callTool({ name, arguments })`
 * - null or undefined: no tools
 */
export type ToolProviderInput =
  Record<string, (args: Record<string, unknown>) => Promise<unknown>> | McpClientLike | null;

/**
 * One tool provider per message: its identity never changes, so the query manager is created once
 * and keeps its cached results. Each call reads the provider most recently passed in, so a function
 * map updated in place, a new closure or a different provider object is used by the next fetch
 * without a refetch. Returns null when no provider is passed.
 */
export function createToolProviderResolver(): (
  input: ToolProviderInput | undefined,
) => ToolProvider | null {
  let current: ToolProviderInput = null;
  const stable: ToolProvider = {
    async callTool(toolName: string, args: Record<string, unknown>): Promise<unknown> {
      const input = current;
      if (input == null) throw new Error("[openui] toolProvider is null");
      // MCP client — has callTool({ name, arguments }) returning MCP envelope
      if (typeof (input as McpClientLike).callTool === "function") {
        const result = await (input as McpClientLike).callTool({
          name: toolName,
          arguments: args,
        });
        return extractToolResult(result);
      }
      // Function map — plain object of async functions
      const map = input as Record<string, (a: Record<string, unknown>) => Promise<unknown>>;
      const fn = map[toolName];
      if (!fn) throw new ToolNotFoundError(toolName, Object.keys(map));
      return fn(args);
    },
  };

  return (input) => {
    current = input ?? null;
    return current == null ? null : stable;
  };
}
