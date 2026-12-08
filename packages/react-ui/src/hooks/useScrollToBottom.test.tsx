// @vitest-environment jsdom
import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useScrollToBottom } from "./useScrollToBottom";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let scroller: HTMLDivElement;
let anchor: HTMLDivElement;
let anchorTop: number;
let resize: ResizeObserverCallback | undefined;
let disconnect: ReturnType<typeof vi.fn>;
let scrollTo: ReturnType<typeof vi.fn>;

function Fixture({ loading = false, scrollOnLoad = true }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollToBottom({
    ref,
    lastMessage: { id: "last-assistant" },
    scrollVariant: "user-message-anchor",
    userMessageSelector: ".user-message",
    isLoadingMessages: loading,
    scrollOnLoad,
  });
  return createElement(
    "div",
    { ref },
    createElement(
      "div",
      null,
      createElement("div", { className: "user-message" }),
      createElement("div", null, "Assistant"),
    ),
  );
}

beforeEach(() => {
  anchorTop = 200;
  resize = undefined;
  disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resize = callback;
      }
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(Fixture, { loading: true })));
  scroller = container.firstElementChild as HTMLDivElement;
  anchor = scroller.querySelector(".user-message") as HTMLDivElement;
  scrollTo = vi.fn();
  Object.defineProperty(scroller, "scrollTo", { value: scrollTo });
  vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue({ top: 0 } as DOMRect);
  vi.spyOn(anchor, "getBoundingClientRect").mockImplementation(
    () => ({ top: anchorTop }) as DOMRect,
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("user-message-anchor on thread load", () => {
  it("repositions the last user message after earlier content grows", () => {
    act(() => root.render(createElement(Fixture)));
    expect(scrollTo).toHaveBeenCalledWith({ top: 200, behavior: "smooth" });

    anchorTop = 360;
    expect(resize).toBeDefined();
    act(() => resize?.([], {} as ResizeObserver));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 360, behavior: "auto" });
    expect(disconnect).not.toHaveBeenCalled();
  });

  it("stops following layout changes when the user scrolls", () => {
    act(() => root.render(createElement(Fixture)));
    act(() => scroller.dispatchEvent(new WheelEvent("wheel", { bubbles: true })));
    anchorTop = 360;
    expect(resize).toBeDefined();
    act(() => resize?.([], {} as ResizeObserver));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalled();
  });

  it("does not observe when automatic scrolling on load is disabled", () => {
    act(() => root.render(createElement(Fixture, { scrollOnLoad: false })));
    expect(scrollTo).not.toHaveBeenCalled();
    expect(resize).toBeUndefined();
  });
});
