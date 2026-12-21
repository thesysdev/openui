// @vitest-environment jsdom
import { scaleLinear } from "d3-scale";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ChartRow } from "../../types";
import { RadarSeries } from "../parts/RadarSeries";

// Four axes; radius 0..100 maps to 0..100px.
const radialScale = scaleLinear().domain([0, 100]).range([0, 100]);
const rows = (values: Array<number | null>): ChartRow[] =>
  values.map((v, i) => ({ axis: `A${i}`, a: v }));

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

const render = (data: ChartRow[], showDots = false) =>
  act(() =>
    root.render(
      <svg>
        <RadarSeries
          data={data}
          dataKeys={["a"]}
          catKey="axis"
          radialScale={radialScale}
          numAxes={data.length}
          colorMap={{ a: "#00f" }}
          fillOpacity={0.3}
          showDots={showDots}
          dotRadius={3}
          hoveredIndex={null}
          animate={false}
        />
      </svg>,
    ),
  );

const count = (sel: string) => container.querySelectorAll(sel).length;

describe("RadarSeries with missing values", () => {
  it("every value present: the usual closed polygon (fill + stroke)", () => {
    render(rows([50, 50, 50, 50]));
    expect(count("polygon")).toBe(2);
    expect(count("polyline")).toBe(0);
  });

  it("a missing axis leaves a gap: an open line plus the fill under it, never a point at 0", () => {
    render(rows([50, null, 50, 50]));
    // One piece (axes 2, 3, 0): one polyline and one fill wedge from the centre.
    expect(count("polyline")).toBe(1);
    expect(count("polygon")).toBe(1);
    const line = container.querySelector("polyline")!.getAttribute("points")!;
    expect(line.split(" ")).toHaveLength(3);
    // Nothing is drawn at the centre for the missing axis' value.
    const wedge = container.querySelector("polygon")!.getAttribute("points")!;
    expect(wedge.startsWith("0,0 ")).toBe(true);
  });

  it("a lone axis between two gaps gets a dot", () => {
    render(rows([50, null, 50, null]));
    expect(count("polyline")).toBe(0);
    expect(count("circle[class*=radar-chart-dot]")).toBe(2);
  });

  it("showDots: no dot at a missing axis", () => {
    render(rows([50, null, 50, 50]), true);
    expect(count("circle[class*=radar-chart-dot]")).toBe(3);
  });
});
