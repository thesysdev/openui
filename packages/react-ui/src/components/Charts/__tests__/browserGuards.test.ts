// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { observeResize, safeMatchMedia } from "../../../utils/browserApis";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("safeMatchMedia", () => {
  it("returns undefined where window.matchMedia does not exist", () => {
    expect(window.matchMedia).toBeUndefined();
    expect(safeMatchMedia("print")).toBeUndefined();
  });

  it("returns the browser's MediaQueryList where it exists", () => {
    const list = { matches: true } as MediaQueryList;
    const matchMedia = vi.fn(() => list);
    vi.stubGlobal("matchMedia", matchMedia);

    expect(safeMatchMedia("print")).toBe(list);
    expect(matchMedia).toHaveBeenCalledWith("print");
  });
});

describe("observeResize", () => {
  it("does nothing where ResizeObserver does not exist", () => {
    expect(globalThis.ResizeObserver).toBeUndefined();
    const onResize = vi.fn();

    const stop = observeResize(document.createElement("div"), onResize);

    expect(() => stop()).not.toThrow();
    expect(onResize).not.toHaveBeenCalled();
  });

  it("observes the element and disconnects when stopped", () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    let callback: ResizeObserverCallback | undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: ResizeObserverCallback) {
          callback = cb;
        }
        observe = observe;
        unobserve() {}
        disconnect = disconnect;
      },
    );
    const element = document.createElement("div");
    const onResize = vi.fn();

    const stop = observeResize(element, onResize);

    expect(observe).toHaveBeenCalledWith(element);
    expect(callback).toBe(onResize);
    stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
