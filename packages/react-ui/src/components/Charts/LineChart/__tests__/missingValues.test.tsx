// @vitest-environment jsdom
import { scaleLinear, scalePoint } from "d3-scale";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AreaSeries } from "../../AreaChart/parts/AreaSeries";
import { useStackedData } from "../../hooks/cartesian/useStackedData";
import type { ChartRow } from "../../types";
import { LineSeries } from "../parts/LineSeries";

// Months 0/100/200/300px apart; y 0..100 maps to 100..0px.
const months = ["Jan", "Feb", "Mar", "Apr"];
const xScale = scalePoint<string>().domain(months).range([0, 300]);
const yScale = scaleLinear().domain([0, 100]).range([100, 0]);
const rows = (values: Array<number | null | undefined>): ChartRow[] =>
  values.map((v, i) => (v === undefined ? { month: months[i]! } : { month: months[i]!, a: v }));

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

const renderSvg = (node: React.ReactNode) => {
  act(() => root.render(<svg>{node}</svg>));
};

const line = (data: ChartRow[], showDots = false) =>
  renderSvg(
    <LineSeries
      data={data}
      dataKeys={["a"]}
      xScale={xScale}
      yScale={yScale}
      variant="linear"
      categoryKey="month"
      colors={{ a: "#00f" }}
      showDots={showDots}
      dotRadius={3}
    />,
  );

const linePath = () => container.querySelector("path")!.getAttribute("d");
const visibleDots = () =>
  Array.from(container.querySelectorAll("circle"))
    .filter((c) => c.getAttribute("display") !== "none")
    .map((c) => `${c.getAttribute("cx")},${c.getAttribute("cy")}`);

describe("LineSeries with missing values", () => {
  it("null is skipped: the line joins Jan to Mar instead of dropping to 0", () => {
    line(rows([10, null, 30, 40]));
    expect(linePath()).toBe("M0,90L200,70L300,60");
  });

  it("a missing key is skipped too", () => {
    line(rows([10, undefined, 30, 40]));
    expect(linePath()).toBe("M0,90L200,70L300,60");
  });

  it("a literal 0 still plots at 0", () => {
    line(rows([10, 0, 30, 40]));
    expect(linePath()).toBe("M0,90L100,100L200,70L300,60");
  });

  it("leading and trailing gaps", () => {
    line(rows([null, 20, 30, null]));
    expect(linePath()).toBe("M100,80L200,70");
  });

  it("showDots draws no dot at a missing point", () => {
    line(rows([10, null, 30, 40]), true);
    expect(visibleDots()).toEqual(["0,90", "200,70", "300,60"]);
  });

  it("points around a gap are joined, so they need no dot without showDots", () => {
    line(rows([null, 20, null, 40]));
    expect(linePath()).toBe("M100,80L300,60");
    expect(visibleDots()).toEqual([]);
  });

  it("a series with a single real point gets a dot even without showDots", () => {
    line(rows([null, 20, null, null]));
    expect(visibleDots()).toEqual(["100,80"]);
  });

  it("no missing values and no showDots: no dots at all", () => {
    line(rows([10, 20, 30, 40]));
    expect(container.querySelectorAll("circle")).toHaveLength(0);
  });
});

function StackedArea({ data }: { data: ChartRow[] }) {
  const stacked = useStackedData(data, ["a", "b"], true, "none");
  return (
    <AreaSeries
      data={data}
      dataKeys={["a", "b"]}
      xScale={xScale}
      yScale={yScale}
      variant="linear"
      stackedData={stacked}
      categoryKey="month"
      transformedKeys={{ a: "a", b: "b" }}
      colors={{ a: "#00f", b: "#f00" }}
      chartId="t"
    />
  );
}

describe("AreaSeries with missing values", () => {
  it("unstacked: the edge line joins across the gap", () => {
    renderSvg(
      <AreaSeries
        data={rows([10, null, 30, 40])}
        dataKeys={["a"]}
        xScale={xScale}
        yScale={yScale}
        variant="linear"
        stackedData={null}
        categoryKey="month"
        transformedKeys={{ a: "a" }}
        colors={{ a: "#00f" }}
        chartId="t"
      />,
    );
    const edge = container.querySelectorAll("path")[1]!.getAttribute("d");
    expect(edge).toBe("M0,90L200,70L300,60");
    expect(visibleDots()).toEqual([]);
  });

  it("stacked: the series above a missing value stack on the joined line and keep their own values", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: 5 },
      { month: "Feb", a: null, b: 5 },
      { month: "Mar", b: 5 },
      { month: "Apr", a: 40, b: 5 },
    ];
    renderSvg(<StackedArea data={data} />);
    const paths = container.querySelectorAll("path");
    // [a fill, a edge, b fill, b edge]. a joins 10 → 40 (20 and 30 between).
    expect(paths[1]!.getAttribute("d")).toBe("M0,90L100,80L200,70L300,60");
    // b sits on that line with its real 5 on top: 15, 25, 35, 45.
    expect(paths[3]!.getAttribute("d")).toBe("M0,85L100,75L200,65L300,55");
  });

  it("stacked: a missing value at the start has nothing to join, so the series above skip it", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: null, b: 5 },
      { month: "Feb", a: 10, b: 5 },
      { month: "Mar", a: 20, b: 5 },
    ];
    renderSvg(<StackedArea data={data} />);
    const paths = container.querySelectorAll("path");
    expect(paths[1]!.getAttribute("d")).toBe("M100,90L200,80");
    expect(paths[3]!.getAttribute("d")).toBe("M100,85L200,75");
  });

  it("stacked: a missing value in the top series leaves the series below untouched", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: 5 },
      { month: "Feb", a: 20, b: null },
      { month: "Mar", a: 30, b: 5 },
    ];
    renderSvg(<StackedArea data={data} />);
    const paths = container.querySelectorAll("path");
    expect(paths[1]!.getAttribute("d")).toBe("M0,90L100,80L200,70");
    // b joins across Feb (5 between 5 and 5), on top of a's real 20: 25.
    expect(paths[3]!.getAttribute("d")).toBe("M0,85L100,75L200,65");
  });
});
