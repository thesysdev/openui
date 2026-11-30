import { describe, expect, it } from "vitest";
import { isStackedValueMissing, toChartNumber } from "./chartValue";

describe("toChartNumber", () => {
  it("keeps real numbers, including a literal 0 and negatives", () => {
    expect(toChartNumber(0)).toBe(0);
    expect(toChartNumber(-4.5)).toBe(-4.5);
    expect(toChartNumber(120)).toBe(120);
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
    ["a boolean", true],
    ["an object", {}],
  ])("treats %s as missing", (_name, value) => {
    expect(toChartNumber(value)).toBeNull();
  });
});

describe("isStackedValueMissing", () => {
  const keys = ["a", "b", "c"];
  it("is false when the series and everything below it have values", () => {
    expect(isStackedValueMissing({ a: 1, b: 2, c: null }, keys, 1)).toBe(false);
  });
  it("is true when the series itself is missing", () => {
    expect(isStackedValueMissing({ a: 1, b: null, c: 3 }, keys, 1)).toBe(true);
  });
  it("is true when a series below it is missing", () => {
    expect(isStackedValueMissing({ b: 2, c: 3 }, keys, 2)).toBe(true);
  });
  it("a literal 0 below is a known value", () => {
    expect(isStackedValueMissing({ a: 0, b: 2 }, keys, 1)).toBe(false);
  });
});
