import { curveLinear, curveMonotoneX, area as d3Area, line as d3Line } from "d3-shape";
import { describe, expect, it } from "vitest";
import {
  AREA_STRIDE,
  buildAreaD,
  buildAreaEdgeD,
  buildLineD,
  LINE_STRIDE,
  seriesCurve,
} from "./seriesGeometry";

type Pt = { x: number; y0: number; y1: number; yEdge: number };

const pts: Pt[] = [
  { x: 0, y0: 200, y1: 120, yEdge: 120 },
  { x: 50, y0: 200, y1: 80, yEdge: 80 },
  { x: 100, y0: 200, y1: 150, yEdge: 150 },
  { x: 150, y0: 200, y1: 60, yEdge: 60 },
];

const lineVector = Float64Array.from(pts.flatMap((p) => [p.x, p.y1]));
const areaVector = Float64Array.from(pts.flatMap((p) => [p.x, p.y0, p.y1, p.yEdge]));

describe("flat-vector path builders match direct d3 output", () => {
  it.each([
    ["linear", curveLinear],
    ["monotoneX", curveMonotoneX],
  ] as const)("buildLineD (%s curve)", (_name, curve) => {
    const direct = d3Line<Pt>()
      .x((p) => p.x)
      .y((p) => p.y1)
      .curve(curve)(pts);
    expect(buildLineD(lineVector, curve)).toBe(direct);
    expect(lineVector.length).toBe(pts.length * LINE_STRIDE);
  });

  it.each([
    ["linear", curveLinear],
    ["monotoneX", curveMonotoneX],
  ] as const)("buildAreaD (%s curve)", (_name, curve) => {
    const direct = d3Area<Pt>()
      .x((p) => p.x)
      .y0((p) => p.y0)
      .y1((p) => p.y1)
      .curve(curve)(pts);
    expect(buildAreaD(areaVector, curve)).toBe(direct);
    expect(areaVector.length).toBe(pts.length * AREA_STRIDE);
  });

  it("buildAreaEdgeD strokes the yEdge scalar, not y1", () => {
    // A diverging-stack shape: the edge differs from y1 on the "negative"
    // point (index 2), which is exactly what the edge scalar exists for.
    const edgy = areaVector.slice();
    edgy[2 * AREA_STRIDE + 3] = 230; // negative segment: edge = y(d[0]) below zero
    const direct = d3Line<number>()
      .x((i) => edgy[i * AREA_STRIDE]!)
      .y((i) => edgy[i * AREA_STRIDE + 3]!)
      .curve(curveLinear)(pts.map((_, i) => i));
    expect(buildAreaEdgeD(edgy, curveLinear)).toBe(direct);
    expect(buildAreaEdgeD(edgy, curveLinear)).not.toBe(buildLineD(lineVector, curveLinear));
  });

  it("empty vectors build empty path data", () => {
    expect(buildLineD(new Float64Array(0), curveLinear)).toBe("");
    expect(buildAreaD(new Float64Array(0), curveLinear)).toBe("");
    expect(buildAreaEdgeD(new Float64Array(0), curveLinear)).toBe("");
  });
});

describe("seriesCurve (line/area variant → curve)", () => {
  it("steps halfway between points, so the last value keeps a flat run", () => {
    // Two points 100px apart: flat to the midpoint, up, flat to the last point.
    const two = Float64Array.from([0, 10, 100, 20]);
    expect(buildLineD(two, seriesCurve("step"))).toBe("M0,10L50,10L50,20L100,20");
  });

  it("maps linear and natural, and falls back to natural for anything else", () => {
    expect(seriesCurve("linear")).toBe(curveLinear);
    expect(seriesCurve("natural")).toBe(curveMonotoneX);
    // Streaming placeholders and unknown values must still yield a curve.
    expect(seriesCurve("")).toBe(curveMonotoneX);
    expect(seriesCurve(undefined)).toBe(curveMonotoneX);
    expect(seriesCurve("constructor")).toBe(curveMonotoneX);
  });
});

describe("missing values (NaN y) are skipped: the path joins the real points", () => {
  // Points 50px apart; NaN marks the missing ones.
  const line = (ys: number[]) => Float64Array.from(ys.flatMap((y, i) => [i * 50, y]));
  const area = (ys: number[]) => Float64Array.from(ys.flatMap((y, i) => [i * 50, 200, y, y]));

  it("interior gap: the line goes straight from Jan to Mar, nothing at 0", () => {
    expect(buildLineD(line([10, NaN, 30, 40]), curveLinear)).toBe("M0,10L100,30L150,40");
  });

  it("leading and trailing gaps: the line starts and ends at the real points", () => {
    expect(buildLineD(line([NaN, 20, 30, NaN]), curveLinear)).toBe("M50,20L100,30");
  });

  it("all values missing: an empty path", () => {
    expect(buildLineD(line([NaN, NaN]), curveLinear)).toBe("");
  });

  it("a real 0 still plots (only non-finite values are skipped)", () => {
    expect(buildLineD(line([10, 0, 30]), curveLinear)).toBe("M0,10L50,0L100,30");
  });

  it("area fill and edge both join across the gap", () => {
    const v = area([10, NaN, 30, 40]);
    expect(buildAreaD(v, curveLinear)).toBe("M0,10L100,30L150,40L150,200L100,200L0,200Z");
    expect(buildAreaEdgeD(v, curveLinear)).toBe("M0,10L100,30L150,40");
  });

  it("curved lines join too, with no NaN in the path", () => {
    const d = buildLineD(line([10, 20, NaN, 40, 50]), curveMonotoneX);
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d).not.toContain("NaN");
  });
});
