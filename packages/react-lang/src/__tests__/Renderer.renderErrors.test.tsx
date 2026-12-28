// @vitest-environment jsdom
import type { OpenUIError } from "@openuidev/lang-core";
import { observability, type ObservabilityEvent } from "@openuidev/observability";
import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library";
import { Renderer } from "../Renderer";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  consoleErrorSpy.mockRestore();
});

function createTestLibrary(shouldThrow: () => boolean) {
  const Card = defineComponent({
    name: "Card",
    description: "Card",
    props: z.object({ children: z.array(z.any()) }),
    component: ({ props, renderNode }) =>
      createElement("section", null, renderNode(props.children) as never),
  });
  const Boom = defineComponent({
    name: "Boom",
    description: "Boom",
    props: z.object({}),
    component: () => {
      if (shouldThrow()) {
        throw new Error("boom");
      }
      return createElement("div", null, "ok");
    },
  });
  const Safe = defineComponent({
    name: "Safe",
    description: "Safe",
    props: z.object({ text: z.string() }),
    component: ({ props }) => createElement("span", null, props.text),
  });
  return createLibrary({ root: "Card", components: [Card, Boom, Safe] });
}

describe("Renderer persistent render errors after streaming", () => {
  it("reports a persistent render error when streaming ends with an unchanged response", () => {
    const library = createTestLibrary(() => true);
    const errors: OpenUIError[][] = [];
    const response = "root = Boom()";

    act(() =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          isStreaming: true,
          onError: (e) => errors.push(e),
        }),
      ),
    );
    expect(errors).toEqual([]);

    act(() =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          isStreaming: false,
          onError: (e) => errors.push(e),
        }),
      ),
    );

    expect(errors.at(-1)).toEqual([
      {
        source: "runtime",
        code: "render-error",
        component: "Boom",
        message: "Component Boom render failed: boom",
      },
    ]);
  });

  it("reports a persistent render error in a nested component when streaming ends", () => {
    const library = createTestLibrary(() => true);
    const errors: OpenUIError[][] = [];
    const response = "root = Card([b])\nb = Boom()";

    act(() =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          isStreaming: true,
          onError: (e) => errors.push(e),
        }),
      ),
    );
    expect(errors).toEqual([]);

    act(() =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          isStreaming: false,
          onError: (e) => errors.push(e),
        }),
      ),
    );

    expect(errors.at(-1)).toEqual([
      {
        source: "runtime",
        code: "render-error",
        component: "Boom",
        message: "Component Boom render failed: boom",
      },
    ]);
  });

  it("suppresses transient render errors that recover before streaming ends", () => {
    let broken = true;
    const library = createTestLibrary(() => broken);
    const errors: OpenUIError[][] = [];
    const response = "root = Boom()";

    act(() =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          isStreaming: true,
          onError: (e) => errors.push(e),
        }),
      ),
    );
    expect(errors).toEqual([]);

    broken = false;
    act(() =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          isStreaming: false,
          onError: (e) => errors.push(e),
        }),
      ),
    );

    expect(container.textContent).toBe("ok");
    expect(errors).toEqual([[]]);
  });

  it("clears reported render errors when a subsequent response renders cleanly", () => {
    const library = createTestLibrary(() => true);
    const errors: OpenUIError[][] = [];

    act(() =>
      root.render(
        createElement(Renderer, {
          response: "root = Boom()",
          library,
          isStreaming: true,
          onError: (e) => errors.push(e),
        }),
      ),
    );
    act(() =>
      root.render(
        createElement(Renderer, {
          response: "root = Boom()",
          library,
          isStreaming: false,
          onError: (e) => errors.push(e),
        }),
      ),
    );
    expect((errors.at(-1) ?? []).map((e) => e.code)).toEqual(["render-error"]);

    act(() =>
      root.render(
        createElement(Renderer, {
          response: 'root = Safe("recovered")',
          library,
          isStreaming: false,
          onError: (e) => errors.push(e),
        }),
      ),
    );

    expect(container.textContent).toBe("recovered");
    expect(errors.at(-1)).toEqual([]);
  });

  it("reports render errors on an initial non-streaming render without looping", () => {
    let renderCount = 0;
    const Boom = defineComponent({
      name: "Boom",
      description: "Boom",
      props: z.object({}),
      component: () => {
        renderCount += 1;
        throw new Error("initial boom");
      },
    });
    const library = createLibrary({ root: "Boom", components: [Boom] });
    const errors: OpenUIError[][] = [];

    act(() =>
      root.render(
        createElement(Renderer, {
          response: "root = Boom()",
          library,
          isStreaming: false,
          onError: (e) => errors.push(e),
        }),
      ),
    );

    expect(errors).toEqual([
      [
        {
          source: "runtime",
          code: "render-error",
          component: "Boom",
          message: "Component Boom render failed: initial boom",
        },
      ],
    ]);
    // Reporting the error via renderErrorRevision must not trigger extra Boom re-renders.
    expect(renderCount).toBeLessThanOrEqual(3);
  });

  it("publishes persistent render errors on the settled observability event", () => {
    const library = createTestLibrary(() => true);
    const events: ObservabilityEvent[] = [];
    const removeListener = observability.listenAll((event) => {
      if (event.detail.kind === "react-lang:stream") events.push(event);
    });
    const response = "root = Boom()";

    try {
      act(() =>
        root.render(
          createElement(Renderer, {
            response,
            library,
            isStreaming: true,
          }),
        ),
      );
      act(() =>
        root.render(
          createElement(Renderer, {
            response,
            library,
            isStreaming: false,
          }),
        ),
      );
    } finally {
      removeListener();
    }

    const settled = events.filter((event) => event.detail["phase"] === "settled");
    expect(settled.at(-1)?.level).toBe("error");
    expect(settled.at(-1)?.detail["errors"]).toEqual([
      {
        source: "runtime",
        code: "render-error",
        component: "Boom",
        message: "Component Boom render failed: boom",
      },
    ]);
  });

  it("preserves reported render errors under StrictMode", () => {
    const library = createTestLibrary(() => true);
    const errors: OpenUIError[][] = [];
    const response = "root = Boom()";

    act(() =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(Renderer, {
            response,
            library,
            isStreaming: true,
            onError: (e) => errors.push(e),
          }),
        ),
      ),
    );
    act(() =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(Renderer, {
            response,
            library,
            isStreaming: false,
            onError: (e) => errors.push(e),
          }),
        ),
      ),
    );

    expect(errors.at(-1)).toEqual([
      {
        source: "runtime",
        code: "render-error",
        component: "Boom",
        message: "Component Boom render failed: boom",
      },
    ]);
  });
});
