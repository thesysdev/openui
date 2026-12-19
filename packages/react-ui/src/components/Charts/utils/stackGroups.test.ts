import { expect, it } from "vitest";
import { getBarSegments, getBarSlots } from "./stackGroups";
import { computeYDomain } from "./yDomain";

it("puts series with the same id in one slot without absorbing ungrouped series", () => {
  expect(getBarSlots(["Android", "Desktop", "iOS"], { Android: "", iOS: "" })).toEqual([
    ["Android", "iOS"],
    ["Desktop"],
  ]);
});

it("accumulates signs independently and only rounds the outermost visible segments", () => {
  expect(
    getBarSegments({ a: 5, b: -2, c: 3, d: -4, e: 0, f: null }, ["a", "b", "c", "d", "e", "f"]),
  ).toEqual([
    { key: "a", from: 0, to: 5, rounded: false },
    { key: "b", from: 0, to: -2, rounded: false },
    { key: "c", from: 5, to: 8, rounded: true },
    { key: "d", from: -2, to: -6, rounded: true },
  ]);
});

it("sizes the domain to each visible stack rather than the total of the row", () => {
  const data = [
    { Desktop: 11, Android: 10, iOS: 9, a: -4, b: -8 },
    { Desktop: 15, Android: -3, iOS: 2, a: 9, b: 8 },
  ];
  const groups = { Android: "mobile", iOS: "mobile", a: "other", b: "other" };

  expect(
    computeYDomain(data, ["Desktop", "Android", "iOS", "a", "b"], false, "sign", groups),
  ).toEqual([-12, 19]);
  expect(computeYDomain(data, ["Desktop", "Android", "a", "b"], false, "sign", groups)).toEqual([
    -12, 17,
  ]);
});
