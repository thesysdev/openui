import { describe, expect, it } from "vitest";
import { getDataKeys } from "./dataUtils";

describe("getDataKeys", () => {
  it("returns every non-category key, in first-seen order", () => {
    expect(getDataKeys([{ month: "Jan", a: 1, b: 2 }], "month")).toEqual(["a", "b"]);
  });

  it("keeps a series whose first row has no value for it", () => {
    const data = [
      { month: "Jan", a: 1 },
      { month: "Feb", a: 2, b: 5 },
    ];
    expect(getDataKeys(data, "month")).toEqual(["a", "b"]);
  });

  it("no rows: no keys", () => {
    expect(getDataKeys([], "month")).toEqual([]);
  });
});
