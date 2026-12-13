// @vitest-environment jsdom
import * as reactComponents from "@openuidev/react-components";
import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as reactUi from "..";

const data = [
  { category: "A", value: 2, other: 3 },
  { category: "B", value: 1, other: 4 },
];
const charts = [
  ["AreaChart", {}],
  ["LineChart", {}],
  ["BarChart", {}],
  ["HorizontalBarChart", {}],
  ["RadarChart", {}],
  ["PieChart", { dataKey: "value" }],
  ["RadialChart", { dataKey: "value" }],
] as const;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom reports the missing canvas on every getContext call.
  vi.spyOn(console, "error").mockImplementation(() => {});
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

// No matchMedia, ResizeObserver or 2D canvas: what a consumer's jsdom test has.
describe.each([
  ["react-components", reactComponents],
  ["react-ui", reactUi],
] as const)("%s charts with default props in plain jsdom", (_packageName, pkg) => {
  it.each(charts)("%s mounts", (name, extra) => {
    expect(window.matchMedia).toBeUndefined();
    expect(globalThis.ResizeObserver).toBeUndefined();
    const Chart = (pkg as unknown as Record<string, ComponentType<Record<string, unknown>>>)[name]!;

    act(() => root.render(<Chart data={data} categoryKey="category" {...extra} />));

    expect(container.firstElementChild).not.toBeNull();
  });
});
