import { describe, expect, it } from "vitest";
import { createMockBob } from "../testing/mock-bob";
import { FORGE_TOOL_DESCRIPTION, createForgeTools } from "../chat-tools";
import { forgePrompt } from "../prompt";

describe("forgePrompt", () => {
  it("includes the forge rules, Bob-Pipe cheat sheet, and default components", () => {
    const prompt = forgePrompt();
    expect(prompt.length).toBeGreaterThan(0);
    for (const fragment of [
      "forge_item",
      "function tool",
      "Bob-Pipe",
      "watertight",
      "pieces",
      "warning",
      "@ToAssistant",
      "Do not generate Query or Mutation",
      "Col",
      "Title",
      "transmission=",
      "emissive=",
      'shader="',
      "subsurf",
      "deform(",
      "text3d(",
      "dirt=",
    ]) {
      expect(prompt).toContain(fragment);
    }
  });
});

describe("createForgeTools", () => {
  it("describes forge_item with Bob, formats and solidity checks", () => {
    for (const fragment of ["Bob", "Bob-Pipe", "watertight", "GLB", "STL", "PNG"]) {
      expect(FORGE_TOOL_DESCRIPTION).toContain(fragment);
    }
  });

  it("exposes forge_item with the shared description and an input schema", () => {
    const tools = createForgeTools(createMockBob());
    expect(tools.forge_item.description).toBe(FORGE_TOOL_DESCRIPTION);
    expect(tools.forge_item.inputSchema).toBeDefined();
    expect(tools.forge_item.execute).toBeDefined();
  });
});
