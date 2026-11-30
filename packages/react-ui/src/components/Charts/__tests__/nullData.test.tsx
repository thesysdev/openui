// @vitest-environment jsdom
// thesysdev/openui#355: a chart given null / undefined data (e.g. before a
// fetch resolves, or a half-streamed answer) shows its empty state instead of
// crashing with "Cannot read properties of null (reading 'map')".
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FunnelChart, HeatmapChart, PieChart, RadarChart, RadialChart, ScatterChart } from "..";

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
