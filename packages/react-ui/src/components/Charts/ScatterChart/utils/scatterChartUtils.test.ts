import { describe, expect, it } from "vitest";
import type { ScatterChartData } from "../types";
import { toPlottableScatterData, toScatterNumber } from "./scatterChartUtils";

describe("toScatterNumber", () => {
  it("treats null, undefined, NaN, Infinity, blank and non-numeric strings as missing", () => {
    for (const value of [null, undefined, NaN, Infinity, -Infinity, "", "  ", "abc", {}, []]) {
      expect(toScatterNumber(value)).toBeNull();
    }
  });

  it("keeps numbers (including 0), numeric strings and booleans", () => {
    expect(toScatterNumber(0)).toBe(0);
    expect(toScatterNumber(-3.5)).toBe(-3.5);
    expect(toScatterNumber("12")).toBe(12);
    expect(toScatterNumber(" 7.5 ")).toBe(7.5);
    expect(toScatterNumber("0")).toBe(0);
    expect(toScatterNumber(true)).toBe(1);
    expect(toScatterNumber(false)).toBe(0);
  });
});

const xs = (data: ScatterChartData) => data.map((ds) => ds.data.map((pt) => pt.x));

// Values like `null` reach the chart from JSON and from the chat stream even
// though `ScatterPoint` types them as numbers.
const points = (rows: Array<Record<string, unknown>>) =>
  rows as unknown as ScatterChartData[number]["data"];

describe("toPlottableScatterData", () => {
  const base = [
    { x: 1, y: 20 },
    { x: 2, y: 25 },
    { x: 3, y: 30 },
  ];

  it.each([
    ["start", 0, [2, 3], [1, 2]],
    ["middle", 1, [1, 3], [0, 2]],
    ["end", 2, [1, 2], [0, 1]],
  ])("drops a point with a missing y at the %s", (_, at, keptX, keptIndexes) => {
    for (const missing of [null, undefined, NaN, "", "n/a"]) {
      const rows = base.map((pt, i) => (i === at ? { ...pt, y: missing } : pt));
      const result = toPlottableScatterData([{ name: "A", data: points(rows) }], "x", "y");
      expect(xs(result.data)).toEqual([keptX]);
      expect(result.pointIndexes).toEqual([keptIndexes]);
    }
  });

  it.each([
    ["start", 0, [25, 30], [1, 2]],
    ["middle", 1, [20, 30], [0, 2]],
    ["end", 2, [20, 25], [0, 1]],
  ])("drops a point with a missing x at the %s", (_, at, keptY, keptIndexes) => {
    const rows = base.map((pt, i) => (i === at ? { ...pt, x: null } : pt));
    const result = toPlottableScatterData([{ name: "A", data: points(rows) }], "x", "y");
    expect(result.data[0]!.data.map((pt) => pt.y)).toEqual(keptY);
    expect(result.pointIndexes).toEqual([keptIndexes]);
  });

  it("keeps a literal 0 on either axis", () => {
    const result = toPlottableScatterData(
      [
        {
          name: "A",
          data: [
            { x: 0, y: 5 },
            { x: 4, y: 0 },
          ],
        },
      ],
      "x",
      "y",
    );
    expect(result.data[0]!.data).toEqual([
      { x: 0, y: 5 },
      { x: 4, y: 0 },
    ]);
  });

  it("reads numeric strings as numbers", () => {
    const result = toPlottableScatterData(
      [{ name: "A", data: points([{ x: "12", y: "3.5", label: "keep" }]) }],
      "x",
      "y",
    );
    expect(result.data[0]!.data).toEqual([{ x: 12, y: 3.5, label: "keep" }]);
  });

  it("reads custom keys and drops points missing them the same way", () => {
    const result = toPlottableScatterData(
      [
        {
          name: "Deals",
          data: points([
            { size: 10, value: 100 },
            { size: 20, value: null },
            { size: "30", value: "300" },
          ]),
        },
      ],
      "size",
      "value",
    );
    expect(result.data[0]!.data).toEqual([
      { size: 10, value: 100, x: 10, y: 100 },
      { size: "30", value: "300", x: 30, y: 300 },
    ]);
    expect(result.pointIndexes).toEqual([[0, 2]]);
  });

  it("keeps a point whose bubble size z is missing or not a number", () => {
    const rows = [
      { x: 1, y: 2 },
      { x: 3, y: 4, z: null },
      { x: 5, y: 6, z: "big" },
    ];
    const result = toPlottableScatterData([{ name: "A", data: points(rows) }], "x", "y");
    expect(result.data[0]!.data).toHaveLength(3);
  });

  it("keeps every dataset, even one left with no points", () => {
    const result = toPlottableScatterData(
      [
        { name: "A", data: points([{ x: null, y: 1 }]) },
        { name: "B", data: [{ x: 1, y: 1 }] },
      ],
      "x",
      "y",
    );
    expect(result.data.map((ds) => ds.name)).toEqual(["A", "B"]);
    expect(xs(result.data)).toEqual([[], [1]]);
    expect(result.pointIndexes).toEqual([[], [0]]);
  });

  it("passes points that already hold numeric x / y through unchanged", () => {
    const point = { x: 1, y: 2, label: "a" };
    const result = toPlottableScatterData([{ name: "A", data: [point] }], "x", "y");
    expect(result.data[0]!.data[0]).toBe(point);
  });
});
