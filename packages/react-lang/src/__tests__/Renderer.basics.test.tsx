// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library";
import { Renderer, type RendererProps } from "../Renderer";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Dummy renderer — never actually renders DOM, used for parser/callback tests
const DummyComponent = () => null;

const TextContent = defineComponent({
  name: "TextContent",
  props: z.object({ text: z.string() }),
  description: "Displays text content",
  component: DummyComponent,
});

const library = createLibrary({ components: [TextContent], root: "TextContent" });

// openui-lang uses assignment syntax: `identifier = Component(args)`
const VALID_RESPONSE = 'root = TextContent("Hello world")';

function renderRenderer(props: Pick<RendererProps, "response" | "onParseResult" | "isStreaming">): {
  container: HTMLDivElement;
  root: Root;
} {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(<Renderer library={library} {...props} />));
  return { container, root };
}

// ─── Renderer ───────────────────────────────────────────────────────────────

describe("Renderer", () => {
  it("renders without errors when response is null", () => {
    const { container, root } = renderRenderer({ response: null });

    expect(container).toBeDefined();

    act(() => root.unmount());
  });

  it("renders without errors when response is empty string", () => {
    const { container, root } = renderRenderer({ response: "" });

    expect(container).toBeDefined();

    act(() => root.unmount());
  });

  it("calls onParseResult with null when response is null", () => {
    const onParseResult = vi.fn();

    const { root } = renderRenderer({ response: null, onParseResult });

    expect(onParseResult).toHaveBeenCalledWith(null);

    act(() => root.unmount());
  });

  it("calls onParseResult with a ParseResult when given valid openui-lang", () => {
    const onParseResult = vi.fn();

    renderRenderer({ response: VALID_RESPONSE, onParseResult });

    expect(onParseResult).toHaveBeenCalled();
    const result = onParseResult.mock.calls[onParseResult.mock.calls.length - 1]![0];
    expect(result).not.toBeNull();
    expect(result.root).toBeDefined();
    expect(result.root).not.toBeNull();
  });

  it("parse result contains the correct component typeName", () => {
    const onParseResult = vi.fn();

    renderRenderer({ response: VALID_RESPONSE, onParseResult });

    const result = onParseResult.mock.calls[onParseResult.mock.calls.length - 1]![0];
    expect(result?.root?.typeName).toBe("TextContent");
  });

  it("defaults isStreaming to false", () => {
    // Should not throw when isStreaming is omitted
    const { container, root } = renderRenderer({ response: null });

    expect(container).toBeDefined();

    act(() => root.unmount());
  });

  it("accepts isStreaming prop without errors", () => {
    const { container, root } = renderRenderer({ response: null, isStreaming: true });

    expect(container).toBeDefined();

    act(() => root.unmount());
  });
});
