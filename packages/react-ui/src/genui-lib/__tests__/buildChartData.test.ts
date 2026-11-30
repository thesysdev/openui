import { describe, expect, it } from "vitest";
import { buildChartData } from "../helpers";

describe("buildChartData: tabular rows (Query results)", () => {
  it("keeps a SQL NULL as null so line and area charts show a gap, not a 0", () => {
    const data = buildChartData(
      ["month", "revenue"],
      [
        ["Jan", 120],
        ["Feb", null],
        ["Mar", 0],
      ],
    );
    expect(data).toEqual([
      { category: "Jan", revenue: 120 },
      { category: "Feb", revenue: null },
      { category: "Mar", revenue: 0 },
    ]);
  });

  it("reads numeric strings and treats empty or non-numeric cells as missing", () => {
    const data = buildChartData(
      ["day", "views"],
      [
        ["Mon", "42"],
        ["Tue", ""],
        ["Wed", "n/a"],
      ],
    );
    expect(data.map((row) => row["views"])).toEqual([42, null, null]);
  });

  it("plots boolean cells as 1 and 0", () => {
    const data = buildChartData(
      ["day", "up"],
      [
        ["Mon", true],
        ["Tue", false],
      ],
    );
    expect(data.map((row) => row["up"])).toEqual([1, 0]);
  });
});
