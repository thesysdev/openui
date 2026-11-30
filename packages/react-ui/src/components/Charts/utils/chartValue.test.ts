import { describe, expect, it } from "vitest";
import { stackInputRows, stackValues, toChartNumber } from "./chartValue";

describe("toChartNumber", () => {
  it("keeps real numbers, including a literal 0 and negatives", () => {
    expect(toChartNumber(0)).toBe(0);
    expect(toChartNumber(-4.5)).toBe(-4.5);
    expect(toChartNumber(120)).toBe(120);
  });

  it("plots booleans as 1 and 0", () => {
    expect(toChartNumber(true)).toBe(1);
    expect(toChartNumber(false)).toBe(0);
  });

  it("reads numeric strings", () => {
    expect(toChartNumber("12")).toBe(12);
    expect(toChartNumber(" 0 ")).toBe(0);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["an empty string", ""],
    ["a blank string", "   "],
    ["a non-numeric string", "n/a"],
    ["an object", {}],
  ])("treats %s as missing", (_name, value) => {
    expect(toChartNumber(value)).toBeNull();
  });
});

describe("stackInputRows", () => {
  it("values as numbers, missing as null, one column per series", () => {
    const data = [
      { m: "Jan", a: 120, b: 40 },
      { m: "Feb", a: null, b: "60" },
      { m: "Mar", a: 130 },
    ];
    expect(stackInputRows(data, ["a", "b"])).toEqual([
      [120, 40],
      [null, 60],
      [130, null],
    ]);
  });
});

describe("stackValues", () => {
  it("a missing value adds nothing (0) and isn't drawn; the others are untouched", () => {
    const data = [
      { a: null, b: 5 },
      { a: 10, b: 5 },
      { a: 30, b: null },
    ];
    const { values, drawn } = stackValues(data, ["a", "b"]);
    expect(values).toEqual([
      [0, 5],
      [10, 5],
      [30, 0],
    ]);
    expect(drawn).toEqual([
      [false, true],
      [true, true],
      [true, false],
    ]);
  });
});
