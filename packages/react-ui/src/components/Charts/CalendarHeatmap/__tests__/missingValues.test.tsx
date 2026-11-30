// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarHeatmap } from "../CalendarHeatmap";

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as any;
  (HTMLCanvasElement.prototype as any).getContext = () => ({
    font: "",
    measureText: (t: string) => ({ width: String(t).length * 7 }),
  });
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("CalendarHeatmap onClick with a missing day", () => {
  it("passes null for a day with no data, and the value for a real day", () => {
    const onClick = vi.fn();
    act(() =>
      root.render(
        <CalendarHeatmap
          data={[
            { date: "2026-01-05", value: 3 },
            { date: "2026-01-06", value: null },
          ]}
          onClick={onClick}
        />,
      ),
    );
    const missing = container.querySelector("[class*=cell--missing]")!;
    act(() => missing.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onClick).toHaveBeenLastCalledWith(expect.any(Date), null);

    const real = [...container.querySelectorAll("[class*=calendar-heatmap-cell]")].find(
      (c) =>
        c !== missing &&
        c.className.baseVal.includes("level-") &&
        !c.className.baseVal.includes("level-0"),
    )!;
    act(() => real.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onClick).toHaveBeenLastCalledWith(expect.any(Date), 3);
  });
});
