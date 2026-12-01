import { OpenUIApiError } from "../../core/errors";
import {
  assertUserIdRequired,
  type ExecutionContext,
  type ToolDefinition,
} from "../../interpreter/types";
import { mcpToolList, runTool, SERVER_INSTRUCTIONS } from "./dashboard-tools";
import type {
  Dashboard,
  DashboardMcpHandler,
  DashboardMcpServer,
  McpClientTransport,
  McpFetch,
} from "./types";

/** Never contacted: `fetch` answers in memory. */
const PLACEHOLDER_URL = "http://openui.invalid/mcp";
/** Optional peers, loaded on first use. */
const MCP_SERVER = "@modelcontextprotocol/server";
const MCP_CLIENT = "@modelcontextprotocol/client";

// The parts of MCP SDK v2 used here, so the package doesn't depend on it.
interface ServerSdk {
  McpServer: new (
    info: { name: string; title: string; version: string },
    options: { capabilities: { tools: object }; instructions: string },
  ) => DashboardMcpServer & {
    server: {
      setRequestHandler(
        method: "tools/list" | "tools/call",
        handler: (
          request: { params: { name: string; arguments?: Record<string, unknown> } },
          ctx: { mcpReq: { signal: AbortSignal } },
        ) => Promise<unknown>,
      ): void;
    };
  };
  createMcpHandler(factory: () => Promise<DashboardMcpServer>): {
    fetch(request: Request): Promise<Response>;
    close(): Promise<void>;
  };
}
interface ClientSdk {
  StreamableHTTPClientTransport: new (url: URL, options: { fetch: McpFetch }) => McpClientTransport;
}

// Imported by name inside `try`: app bundlers ship the peers when installed, and skip them when
// not. The specifiers stay literal, as bundlers don't follow a variable.
async function load<T>(name: typeof MCP_SERVER | typeof MCP_CLIENT, needs: keyof T): Promise<T> {
  let sdk: Partial<T> | undefined;
  try {
    const module: unknown =
      name === MCP_SERVER
        ? await import("@modelcontextprotocol/server")
        : await import("@modelcontextprotocol/client");
    sdk = module as Partial<T>;
  } catch {
    // Not installed: reported below.
  }
  // webpack stands in an empty module for a missing one.
  if (!sdk?.[needs]) {
    throw new OpenUIApiError(
      `Dashboards over MCP need ${name}: install it with your package manager`,
      "missing_dependency",
    );
  }
  return sdk as T;
}

type Core<Context extends ExecutionContext> = Pick<Dashboard<Context>, "create" | "edit" | "get">;

/** The tools as an MCP server for one user. */
export async function dashboardMcpServer<Context extends ExecutionContext>(
  dashboard: Core<Context>,
  data: () => Promise<ToolDefinition[]>,
  context: Context,
): Promise<DashboardMcpServer> {
  assertUserIdRequired(context);
  const { McpServer } = await load<ServerSdk>(MCP_SERVER, "McpServer");
  const server = new McpServer(
    { name: "openui-dashboards", title: "OpenUI Dashboards", version: "1.0.0" },
    { capabilities: { tools: {} }, instructions: SERVER_INSTRUCTIONS },
  );
  const tools = await mcpToolList(data);

  // Plain JSON schemas, so no zod: what `registerTool` installs underneath.
  server.server.setRequestHandler("tools/list", async () => ({ tools }));
  server.server.setRequestHandler("tools/call", async ({ params }, ctx) => {
    const { name, arguments: input = {} } = params;
    try {
      const { text, reminder } = await runTool(dashboard, name, input, context, ctx.mcpReq.signal);
      // The renderer reads content[0].
      return {
        content: [{ type: "text", text }, ...(reminder ? [{ type: "text", text: reminder }] : [])],
      };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      return { content: [{ type: "text", text }], isError: true };
    }
  });
  return server;
}

/** The tools over Streamable HTTP, answered in memory for MCP clients in this process. */
export function dashboardMcpHandler<Context extends ExecutionContext>(
  dashboard: Core<Context>,
  data: () => Promise<ToolDefinition[]>,
  context: Context,
): DashboardMcpHandler {
  assertUserIdRequired(context);

  let inner: ReturnType<ServerSdk["createMcpHandler"]> | undefined;
  const handler = async () =>
    (inner ??= (await load<ServerSdk>(MCP_SERVER, "createMcpHandler")).createMcpHandler(() =>
      dashboardMcpServer(dashboard, data, context),
    ));

  // An MCP client's `fetch(url, init)`: answered here, so `url` is never contacted.
  const fetch: McpFetch = async (input, init) =>
    (await handler()).fetch(input instanceof Request ? input : new Request(input, init));

  return {
    url: PLACEHOLDER_URL,
    fetch,
    async transport() {
      const { StreamableHTTPClientTransport } = await load<ClientSdk>(
        MCP_CLIENT,
        "StreamableHTTPClientTransport",
      );
      return new StreamableHTTPClientTransport(new URL(PLACEHOLDER_URL), { fetch });
    },
    async close() {
      await inner?.close();
    },
  };
}
