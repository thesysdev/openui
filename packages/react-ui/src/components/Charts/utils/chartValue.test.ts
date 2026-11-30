import { describe, expect, it } from "vitest";
import { toChartNumber } from "./chartValue";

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
