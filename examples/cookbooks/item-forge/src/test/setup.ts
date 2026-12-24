// jsdom has no layout engine, so these browser APIs the chart/measurement
// components need must be stood in for. Both stubs are inert: the components
// guard the measured values themselves. jsdom's own requestAnimationFrame IS
// present (vitest sets pretendToBeVisual) — do not stub it.
//
// This file runs once per test file, before any app or test code imports.

if (!("ResizeObserver" in globalThis)) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;
}

// usePrintContext() calls window.matchMedia on every chart mount; without it
// the mount throws per commit. A minimal MediaQueryList is enough.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  const stub = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
  Object.defineProperty(window, "matchMedia", {
    value: stub,
    writable: true,
    configurable: true,
  });
}
