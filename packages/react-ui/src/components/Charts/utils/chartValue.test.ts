import { describe, expect, it } from "vitest";
import { isStackedValueMissing, stackInputRows, stackValues, toChartNumber } from "./chartValue";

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
  const data = [
    { m: "Jan", a: 120, b: 40 },
    { m: "Feb", a: null, b: 60 },
    { m: "Mar", a: 130 },
    { m: "Apr", a: null, b: 70 },
    { m: "May", a: 150, b: null },
  ];

  it("without joining: values as numbers, missing as null", () => {
    expect(stackInputRows(data, ["a", "b"], false)).toEqual([
      [120, 40],
      [null, 60],
      [130, null],
      [null, 70],
      [150, null],
    ]);
  });

  it("joining: a missing value between two real ones takes the straight-line value", () => {
    expect(stackInputRows(data, ["a", "b"], true)).toEqual([
      [120, 40],
      [125, 60],
      [130, 65],
      [140, 70],
      // b has no real value after Apr, so May stays missing.
      [150, null],
    ]);
  });

  it("joins across several missing values in a row", () => {
    const rows = stackInputRows([{ a: 0 }, { a: null }, { a: null }, { a: 30 }], ["a"], true);
    expect(rows.map((r) => r[0])).toEqual([0, 10, 20, 30]);
  });

  it("a missing value at the start stays missing", () => {
    expect(stackInputRows([{ a: null }, { a: 5 }], ["a"], true)).toEqual([[null], [5]]);
  });
});

describe("isStackedValueMissing", () => {
  it("is false when the series and everything below it have values", () => {
    expect(isStackedValueMissing([1, 2, null], 1)).toBe(false);
  });
  it("is true when the series itself is missing", () => {
    expect(isStackedValueMissing([1, null, 3], 1)).toBe(true);
  });
  it("is true when a series below it is missing", () => {
    expect(isStackedValueMissing([null, 2, 3], 2)).toBe(true);
  });
  it("a 0 below is a known value", () => {
    expect(isStackedValueMissing([0, 2], 1)).toBe(false);
  });
});

describe("stackValues", () => {
  const data = [
    { a: null, b: 5 },
    { a: 10, b: 5 },
    { a: null, b: 5 },
    { a: 30, b: null },
  ];
  it("zero (bars): missing stacks as 0, each series drawn where it has a value", () => {
    const { values, drawn } = stackValues(data, ["a", "b"], "zero");
    expect(values).toEqual([
      [0, 5],
      [10, 5],
      [0, 5],
      [30, 0],
    ]);
    expect(drawn).toEqual([
      [false, true],
      [true, true],
      [false, true],
      [true, false],
    ]);
  });
  it("join (areas): joins between real values; a series on an unknown base adds 0 and isn't drawn", () => {
    const { values, drawn } = stackValues(data, ["a", "b"], "join");
    expect(values).toEqual([
      [0, 0],
      [10, 5],
      [20, 5],
      [30, 0],
    ]);
    expect(drawn).toEqual([
      [false, false],
      [true, true],
      [true, true],
      [true, false],
    ]);
  });
  it("skip (step areas): nothing is joined", () => {
    const { drawn } = stackValues(data, ["a", "b"], "skip");
    expect(drawn).toEqual([
      [false, false],
      [true, true],
      [false, false],
      [true, false],
    ]);
  });
});
