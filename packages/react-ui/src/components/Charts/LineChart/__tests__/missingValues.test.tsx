// @vitest-environment jsdom
import { scaleLinear, scalePoint } from "d3-scale";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AreaSeries } from "../../AreaChart/parts/AreaSeries";
import { useStackedData } from "../../hooks/cartesian/useStackedData";
import type { ChartRow } from "../../types";
import { stackValues } from "../../utils/chartValue";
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
    .map(
      (c) =>
        `${+Number(c.getAttribute("cx")).toFixed(3)},${+Number(c.getAttribute("cy")).toFixed(3)}`,
    );

describe("LineSeries with missing values", () => {
  it("null leaves a gap instead of dropping to 0", () => {
    line(rows([10, null, 30, 40]));
    expect(linePath()).toBe("M0,90ZM200,70L300,60");
  });

  it("a missing key is a gap too", () => {
    line(rows([10, undefined, 30, 40]));
    expect(linePath()).toBe("M0,90ZM200,70L300,60");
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

  it("a lone point between gaps gets a dot even without showDots", () => {
    line(rows([null, 20, null, 40]));
    expect(visibleDots()).toEqual(["100,80", "300,60"]);
  });

  it("no missing values and no showDots: no dots at all", () => {
    line(rows([10, 20, 30, 40]));
    expect(container.querySelectorAll("circle")).toHaveLength(0);
  });
});

function StackedArea({
  data,
  variant = "linear",
}: {
  data: ChartRow[];
  variant?: "linear" | "natural" | "step";
}) {
  const stacked = useStackedData(data, ["a", "b"], true, "none");
  const drawn = stackValues(data, ["a", "b"]).drawn;
  return (
    <AreaSeries
      data={data}
      dataKeys={["a", "b"]}
      xScale={xScale}
      yScale={yScale}
      variant={variant}
      stackedData={stacked}
      stackDrawn={drawn}
      categoryKey="month"
      transformedKeys={{ a: "a", b: "b" }}
      colors={{ a: "#00f", b: "#f00" }}
      chartId="t"
    />
  );
}

/** The `[x0, x1]` of each clip rect for series `key` (rects are padded 1px). */
const clipRuns = (key: string) =>
  Array.from(container.querySelectorAll(`#clip-t-${key} rect`)).map((r) => [
    Number(r.getAttribute("x")) + 1,
    Number(r.getAttribute("x")) + Number(r.getAttribute("width")) - 1,
  ]);

describe("AreaSeries with missing values", () => {
  it("unstacked: the area breaks at the gap; a point left alone gets a dot", () => {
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
    expect(edge).toBe("M0,90ZM200,70L300,60");
    expect(visibleDots()).toEqual(["0,90"]);
  });

  it("stacked: a missing lower value adds nothing, so the series above still show and connect", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: 5 },
      { month: "Feb", a: null, b: 5 },
      { month: "Mar", b: 5 },
      { month: "Apr", a: 40, b: 5 },
    ];
    renderSvg(<StackedArea data={data} />);
    const paths = container.querySelectorAll("path");
    // b sits on whatever a has: 10+5, nothing+5, nothing+5, 40+5.
    expect(paths[3]!.getAttribute("d")).toBe("M0,85L100,95L200,95L300,55");
    expect(clipRuns("b")).toEqual([[0, 300]]);
    // a has a gap in Feb–Mar: Jan and Apr stand alone, so they're shown as
    // dots, with no sliver of fill.
    expect(clipRuns("a")).toEqual([]);
    expect(visibleDots()).toEqual(["0,90", "300,60"]);
  });

  it("stacked: a missing value in the top series is a gap in that series only", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: 5 },
      { month: "Feb", a: 20, b: null },
      { month: "Mar", a: 30, b: 5 },
    ];
    renderSvg(<StackedArea data={data} />);
    const paths = container.querySelectorAll("path");
    expect(paths[1]!.getAttribute("d")).toBe("M0,90L100,80L200,70");
    // b has a gap in Feb: Jan and Mar stand alone, shown as dots.
    expect(clipRuns("b")).toEqual([]);
    expect(visibleDots()).toEqual(["0,85", "200,65"]);
  });

  it("stacked: a series that starts later is built on the same points as the one below (no overlap)", () => {
    // b has no value in Jan. Its band is built on a's four points (zero-thick
    // in Jan) and clipped to Feb–Apr, so its bottom edge IS a's top edge,
    // even on a curved variant.
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: null },
      { month: "Feb", a: 40, b: 10 },
      { month: "Mar", a: 10, b: 10 },
      { month: "Apr", a: 40, b: 10 },
    ];
    renderSvg(<StackedArea data={data} variant="natural" />);
    const paths = container.querySelectorAll("path");
    const bFill = paths[2]!.getAttribute("d")!;
    expect(paths[1]!.getAttribute("d")!.startsWith("M0,90")).toBe(true);
    for (const x of ["0,", "100,", "200,", "300,"]) expect(bFill).toContain(x);
    expect(clipRuns("b")).toEqual([[100, 300]]);
  });

  it("stacked: a missing first value is a gap in that series only", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: null, b: 5 },
      { month: "Feb", a: 10, b: 5 },
      { month: "Mar", a: 20, b: 5 },
    ];
    renderSvg(<StackedArea data={data} />);
    expect(clipRuns("a")).toEqual([[100, 200]]);
    expect(clipRuns("b")).toEqual([[0, 200]]);
    expect(container.querySelectorAll("path")[3]!.getAttribute("d")).toBe("M0,95L100,85L200,75");
  });

  it("stacked step: a gap in the missing series, never a step at a made-up value", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: 5 },
      { month: "Feb", a: null, b: 5 },
      { month: "Mar", a: 30, b: 5 },
      { month: "Apr", a: 30, b: 5 },
    ];
    renderSvg(<StackedArea data={data} variant="step" />);
    expect(container.querySelectorAll("path")[1]!.getAttribute("d")).not.toContain(",80");
    // Each step point owns the flat run halfway to its neighbours.
    expect(clipRuns("a")).toEqual([
      [0, 50],
      [150, 300],
    ]);
    expect(clipRuns("b")).toEqual([[0, 300]]);
  });

  it("stacked: a series drawn at a single point gets a dot", () => {
    const data: ChartRow[] = [
      { month: "Jan", a: 10, b: null },
      { month: "Feb", a: 20, b: 5 },
      { month: "Mar", a: 30, b: null },
    ];
    renderSvg(<StackedArea data={data} />);
    expect(clipRuns("b")).toEqual([]);
    expect(visibleDots()).toEqual(["100,75"]);
  });
});
