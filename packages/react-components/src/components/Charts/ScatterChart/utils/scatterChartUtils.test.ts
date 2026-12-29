import { describe, expect, it } from "vitest";
import type { ScatterChartData } from "../types";
import { calculateScatterDomain } from "./scatterChartUtils";

describe("calculateScatterDomain", () => {
  it("pads both axes so extreme points sit inside the plot area", () => {
    const data: ScatterChartData = [
      {
        name: "Runs",
        data: [
          { x: 1, y: 2 },
          { x: 2, y: 3.5 },
          { x: 3, y: 2.8 },
        ],
      },
    ];

    const xDomain = calculateScatterDomain(data, "x");
    const yDomain = calculateScatterDomain(data, "y");

    expect(xDomain[0]).toBeLessThan(1);
    expect(xDomain[1]).toBeGreaterThan(3);
    expect(yDomain[0]).toBeLessThan(2);
    expect(yDomain[1]).toBeGreaterThan(3.5);
  });

  it("keeps non-negative data anchored at or above zero", () => {
    const data: ScatterChartData = [
      {
        name: "Series",
        data: [
          { x: 0.5, y: 1 },
          { x: 10, y: 100 },
        ],
      },
    ];

    const [xMin] = calculateScatterDomain(data, "x");
    const [yMin] = calculateScatterDomain(data, "y");

    expect(xMin).toBe(0);
    expect(yMin).toBe(0);
  });

  it("preserves negative lower bounds without clamping to zero", () => {
    const data: ScatterChartData = [
      {
        name: "Negative",
        data: [
          { x: -10, y: -20 },
          { x: -2, y: -5 },
        ],
      },
    ];

    const [xMin, xMax] = calculateScatterDomain(data, "x");
    const [yMin, yMax] = calculateScatterDomain(data, "y");

    expect(xMin).toBeLessThan(-10);
    expect(xMax).toBeGreaterThan(-2);
    expect(yMin).toBeLessThan(-20);
    expect(yMax).toBeGreaterThan(-5);
  });

  it("adds non-zero padding when all points share the same coordinate", () => {
    const data: ScatterChartData = [{ name: "Single", data: [{ x: 5, y: 5 }] }];

    const [xMin, xMax] = calculateScatterDomain(data, "x");
    expect(xMin).toBeLessThan(5);
    expect(xMax).toBeGreaterThan(5);
  });

  it("falls back to [0, 100] for empty data", () => {
    expect(calculateScatterDomain([], "x")).toEqual([0, 100]);
    expect(calculateScatterDomain([{ name: "Empty", data: [] }], "y")).toEqual([0, 100]);
  });
});
