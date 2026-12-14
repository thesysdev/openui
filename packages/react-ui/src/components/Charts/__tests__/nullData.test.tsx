// @vitest-environment jsdom
// #355: charts given null data show the empty state instead of crashing.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AreaChart,
  BarChart,
  CalendarHeatmap,
  FunnelChart,
  HeatmapChart,
  HorizontalBarChart,
  LineChart,
  MiniAreaChart,
  MiniBarChart,
  MiniLineChart,
  PieChart,
  RadarChart,
  RadialChart,
  ScatterChart,
  SegmentedBar,
} from "..";

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no layout APIs; the charts measure their container and labels.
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

class Catch extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  override state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  override render() {
    return this.state.err ? <p>Crashed: {this.state.err.message}</p> : this.props.children;
  }
}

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

const charts: Array<[string, React.ComponentType<any>, Record<string, unknown>]> = [
  ["PieChart", PieChart, { categoryKey: "k", dataKey: "v" }],
  ["RadialChart", RadialChart, { categoryKey: "k", dataKey: "v" }],
  ["RadarChart", RadarChart, { categoryKey: "k" }],
  ["ScatterChart", ScatterChart, {}],
  ["HeatmapChart", HeatmapChart, { categoryKey: "k" }],
  ["FunnelChart", FunnelChart, { categoryKey: "k", dataKey: "v" }],
  ["LineChart", LineChart, { categoryKey: "k" }],
  ["AreaChart", AreaChart, { categoryKey: "k" }],
  ["BarChart", BarChart, { categoryKey: "k" }],
  ["HorizontalBarChart", HorizontalBarChart, { categoryKey: "k" }],
  ["SegmentedBar", SegmentedBar, { categoryKey: "k", dataKey: "v" }],
];

describe("charts given null or undefined data (#355)", () => {
  it.each(
    charts.flatMap(([name, Chart, props]) => [
      [name, null, Chart, props] as const,
      [name, undefined, Chart, props] as const,
    ]),
  )("%s with data=%s shows the empty state", (_name, data, Chart, props) => {
    act(() =>
      root.render(
        <Catch>
          <Chart {...props} data={data} />
        </Catch>,
      ),
    );
    expect(container.textContent).not.toContain("Crashed");
    expect(container.textContent).toContain("No data available");
  });
});

it.each([null, undefined])("CalendarHeatmap with data=%s renders without crashing", (data) => {
  act(() =>
    root.render(
      <Catch>
        <CalendarHeatmap data={data} />
      </Catch>,
    ),
  );
  expect(container.textContent).not.toContain("Crashed");
});

describe("mini charts with missing data", () => {
  it.each([
    ["MiniLineChart", MiniLineChart],
    ["MiniAreaChart", MiniAreaChart],
    ["MiniBarChart", MiniBarChart],
  ] as const)("%s renders data=null and null values without crashing", (_name, Mini) => {
    for (const data of [null, [5, null, 7, null, 9], [{ value: 3 }, { value: null }]]) {
      act(() =>
        root.render(
          <Catch>
            <Mini data={data as any} />
          </Catch>,
        ),
      );
      expect(container.textContent).not.toContain("Crashed");
    }
  });
});

it("renders mixed stacks in shared slots without changing fully stacked bars", () => {
  const data = [{ day: "Mon", Desktop: 11, Android: 10, iOS: 9 }];
  const stackGroups = { Android: "Desktop", iOS: "Desktop" };

  function paths(variant: "grouped" | "stacked", groups?: typeof stackGroups) {
    act(() =>
      root.render(
        <BarChart
          categoryKey="day"
          data={data}
          width={300}
          height={200}
          barRadius={0}
          variant={variant}
          stackGroups={groups}
          isAnimationActive={false}
        />,
      ),
    );
    return Array.from(container.querySelectorAll("path.openui-bar-chart-bar"), (path) =>
      path.getAttribute("d"),
    );
  }

  const leadingX = (path: string | null) => path?.match(/^M\s*(-?[\d.]+)/)?.[1];
  const mixedX = paths("grouped", stackGroups).map(leadingX);
  expect(mixedX).toHaveLength(3);
  expect(mixedX.every((x) => x !== undefined)).toBe(true);
  expect(mixedX[1]).toBe(mixedX[2]);
  expect(mixedX[0]).not.toBe(mixedX[1]);
  expect(new Set(paths("grouped").map(leadingX)).size).toBe(3);
  expect(paths("stacked", stackGroups)).toEqual(paths("stacked"));
});

it("draws a null variant as grouped, with and without stack groups", () => {
  const data = [{ day: "Mon", Desktop: 11, Android: 10, iOS: 9 }];

  function leadingXs(stackGroups?: Record<string, string>) {
    act(() =>
      root.render(
        <BarChart
          categoryKey="day"
          data={data}
          width={300}
          height={200}
          barRadius={0}
          variant={null as unknown as undefined}
          stackGroups={stackGroups}
          isAnimationActive={false}
        />,
      ),
    );
    return Array.from(
      container.querySelectorAll("path.openui-bar-chart-bar"),
      (path) => path.getAttribute("d")?.match(/^M\s*(-?[\d.]+)/)?.[1],
    );
  }

  expect(new Set(leadingXs()).size).toBe(3);
  const mixed = leadingXs({ Android: "mobile", iOS: "mobile" });
  expect(mixed).toHaveLength(3);
  expect(mixed[1]).toBe(mixed[2]);
  expect(mixed[0]).not.toBe(mixed[1]);
});
