// @vitest-environment jsdom
import {
  PieChart as ReactComponentsPieChart,
  ThemeProvider as ReactComponentsThemeProvider,
  useSystemThemeMode,
} from "@openuidev/react-components";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WelcomeMascot } from "../../AgentInterface/components/WelcomeMascot";
import { PieChart as ReactUiPieChart } from "../PieChart";
import { usePrintContext } from "../hooks/core/usePrintContext";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let originalMatchMedia: typeof window.matchMedia | undefined;

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  originalMatchMedia = window.matchMedia;
  // jsdom leaves window.matchMedia undefined by default; ensure it is absent
  // even if a previous test stubbed it.
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: undefined,
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  });
  vi.restoreAllMocks();
});

const pieData = [
  { who: "a", count: 2 },
  { who: "b", count: 1 },
];

describe("matchMedia feature guards in jsdom", () => {
  it("mounts react-components PieChart (donut) without window.matchMedia", () => {
    expect(() => {
      act(() => {
        root.render(
          <ReactComponentsThemeProvider mode="light">
            <ReactComponentsPieChart
              data={pieData}
              categoryKey="who"
              dataKey="count"
              variant="donut"
              format="percentage"
            />
          </ReactComponentsThemeProvider>,
        );
      });
    }).not.toThrow();
  });

  it("mounts react-ui PieChart (donut) without window.matchMedia", () => {
    expect(() => {
      act(() => {
        root.render(
          <ReactComponentsThemeProvider mode="light">
            <ReactUiPieChart
              data={pieData}
              categoryKey="who"
              dataKey="count"
              variant="donut"
              format="percentage"
            />
          </ReactComponentsThemeProvider>,
        );
      });
    }).not.toThrow();
  });

  it("usePrintContext returns false when window.matchMedia is unavailable", () => {
    let printing: boolean | undefined;
    const Probe = () => {
      printing = usePrintContext();
      return null;
    };

    act(() => {
      root.render(<Probe />);
    });

    expect(printing).toBe(false);
  });

  it("usePrintContext tracks print mediaQuery changes when window.matchMedia is available", () => {
    let matches = false;
    let listener: ((e: MediaQueryListEvent) => void) | null = null;
    const removeEventListener = vi.fn(() => {
      listener = null;
    });

    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches,
        media: query,
        onchange: null,
        addEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
          listener = cb;
        },
        removeEventListener,
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      })),
    });

    let printing: boolean | undefined;
    const Probe = () => {
      printing = usePrintContext();
      return null;
    };

    act(() => {
      root.render(<Probe />);
    });
    expect(printing).toBe(false);

    act(() => {
      matches = true;
      listener?.({ matches: true } as MediaQueryListEvent);
    });
    expect(printing).toBe(true);

    act(() => {
      root.unmount();
    });
    expect(removeEventListener).toHaveBeenCalledTimes(1);
    // Re-create root so afterEach unmount succeeds cleanly.
    root = createRoot(container);
  });

  it("useSystemThemeMode falls back to light without window.matchMedia", () => {
    let mode: string | undefined;
    const Probe = () => {
      mode = useSystemThemeMode();
      return null;
    };

    act(() => {
      root.render(<Probe />);
    });

    expect(mode).toBe("light");
  });

  it("mounts WelcomeMascot without window.matchMedia", () => {
    expect(() => {
      act(() => {
        root.render(<WelcomeMascot />);
      });
    }).not.toThrow();
  });

  it("handles matchMedia returning undefined without throwing", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });

    let printing: boolean | undefined;
    const Probe = () => {
      printing = usePrintContext();
      return null;
    };

    expect(() => {
      act(() => {
        root.render(<Probe />);
      });
    }).not.toThrow();
    expect(printing).toBe(false);
  });
});
