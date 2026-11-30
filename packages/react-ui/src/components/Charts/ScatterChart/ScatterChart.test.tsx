// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScatterChart } from "./ScatterChart";
import type { ScatterChartData, ScatterChartProps } from "./types";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no canvas: measure labels at a fixed 7px per character.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    font: "",
    measureText: (text: string) => ({ width: text.length * 7 }),
  } as unknown as CanvasRenderingContext2D);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const render = (props: Partial<ScatterChartProps> & { data: unknown }) => {
  act(() =>
    root.render(
      <ScatterChart width={400} height={300} {...(props as ScatterChartProps)} legend={false} />,
    ),
  );
};

const dots = () => [...container.querySelectorAll("circle")];
const cy = (dot: Element) => Number(dot.getAttribute("cy"));
// Y-axis ticks are the end-anchored labels; x-axis ticks are centred.
const yTicks = () =>
  [...container.querySelectorAll('svg text[text-anchor="end"]')].map((t) => Number(t.textContent));

const deals = (y2: unknown) =>
  [
    {
      name: "Deals",
      data: [
        { x: 1, y: 20 },
        { x: 2, y: y2 },
        { x: 3, y: 30 },
        { x: 4, y: 50 },
      ],
    },
  ] as unknown as ScatterChartData;

describe("ScatterChart with a missing coordinate", () => {
  it("does not draw a point whose y is missing", () => {
    // Which values count as missing is covered by toChartNumber's tests.
    render({ data: deals(null) });

    const drawn = dots();
    expect(drawn).toHaveLength(3);
    for (const dot of drawn) {
      expect(dot.hasAttribute("cy")).toBe(true);
      expect(Number.isFinite(cy(dot))).toBe(true);
    }
    // The highest value (50) is the top dot; nothing sits above it.
    const [y20, y30, y50] = drawn.map(cy);
    expect(y50).toBeLessThan(y30!);
    expect(y30).toBeLessThan(y20!);
    // The y axis spans the values that exist (20–50), not down to 0.
    expect(Math.min(...yTicks())).toBe(20);
    expect(Math.max(...yTicks())).toBe(50);
  });

  it("draws the same points with custom keys", () => {
    render({
      data: [
        {
          name: "Deals",
          data: [
            { size: 1, value: 20 },
            { size: 2, value: null },
            { size: 3, value: 30 },
            { size: 4, value: 50 },
          ],
        },
      ] as unknown as ScatterChartData,
      xAxisDataKey: "size",
      yAxisDataKey: "value",
    });
    expect(dots()).toHaveLength(3);
    expect(Math.min(...yTicks())).toBe(20);
  });

  it("still draws a point at 0", () => {
    render({ data: deals(0) });
    expect(dots()).toHaveLength(4);
    expect(Math.min(...yTicks())).toBe(0);
  });

  it("shows the empty state when no point has both coordinates", () => {
    render({
      data: [
        {
          name: "Deals",
          data: [
            { x: 1, y: null },
            { x: null, y: 2 },
          ],
        },
      ] as unknown as ScatterChartData,
    });
    expect(dots()).toHaveLength(0);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.textContent).toContain("No data available");
  });

  it("reports the clicked point's index in the original data", () => {
    const onClick = vi.fn();
    render({ data: deals(null), onClick });

    // The dot for x=3 (index 2 in `data`; index 1 among the drawn dots).
    const target = dots()[1]!;
    const plot = target.closest("g")!.parentElement!.parentElement!;
    const box = plot.getBoundingClientRect();
    const clientX = box.left + Number(target.getAttribute("cx"));
    const clientY = box.top + cy(target);

    act(() => {
      plot.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX, clientY }));
    });
    act(() => {
      plot.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX, clientY }));
    });

    expect(onClick).toHaveBeenCalledTimes(1);
    const [point, datasetName, datasetIndex, pointIndex] = onClick.mock.calls[0]!;
    expect(point).toMatchObject({ x: 3, y: 30 });
    expect([datasetName, datasetIndex, pointIndex]).toEqual(["Deals", 0, 2]);
  });
});
