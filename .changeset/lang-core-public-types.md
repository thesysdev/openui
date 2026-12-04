---
"@openuidev/lang-core": patch
---

Public types accept real generated specs, MCP tool lists and MCP clients: a `$defs` entry may use any JSON Schema keyword (`oneOf`, `enum`, `allOf`, `id`), `ToolSpec.outputSchema` is optional, `library.toSpec()` is typed as the `LibrarySpec` with `schema` it returns, and `McpClientLike` / `extractToolResult` take the `@modelcontextprotocol/sdk` `Client` and its `callTool` result.
