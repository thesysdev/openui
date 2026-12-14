import { scaleLinear } from "d3-scale";
import { describe, expect, it } from "vitest";
import { layoutNumericXTicks } from "./layoutNumericXTicks";

// Approximate the default chart font without relying on a browser canvas.
const context = {
  measureText: (label: string) => ({ width: label.length * 6.5 }),
} as unknown as CanvasRenderingContext2D;

describe("layoutNumericXTicks", () => {
  it.each([
    { width: 390, max: 0.00031, step: 0.0001 },
    { width: 720, max: 0.031, step: 0.005 },
  ])(
    "accounts for the full width of end-aligned bar labels at $width px",
    ({ width, max, step }) => {
      const scale = scaleLinear()
        .domain([0, max])
        .nice()
        .range([2, width - 2]);
      const ticks = layoutNumericXTicks(scale, width, context, true);
      expect(ticks[1]?.value).toBe(step);
      const last = ticks.at(-1)!;
      const previous = ticks.at(-2)!;
      expect(last.anchor).toBe("end");
      expect(last.x - context.measureText(last.label).width).toBeGreaterThan(
        previous.x + context.measureText(previous.label).width / 2,
      );
    },
  );

  it("fits scatter labels when D3 returns more ticks than requested", () => {
    const scale = scaleLinear().domain([0.0001, 0.00031]).nice().range([0, 435]);
    expect(scale.ticks(7)).toHaveLength(12);
    const ticks = layoutNumericXTicks(scale, 435, context);
    expect(ticks.map((t) => t.label)).toEqual([
      "0.00010",
      "0.00015",
      "0.00020",
      "0.00025",
      "0.00030",
    ]);
    expect(ticks[0]?.anchor).toBe("start");
    expect(ticks.at(-1)?.anchor).toBe("middle");
  });

  it("aligns scatter endpoints inward and preserves the existing density when labels fit", () => {
    const scale = scaleLinear().domain([0, 40]).range([0, 390]);
    const ticks = layoutNumericXTicks(scale, 390, context);
    expect(ticks.map((t) => t.value)).toEqual(scale.ticks(6));
    expect(ticks.map((t) => t.x)).toEqual(scale.ticks(6).map((v) => scale(v)));
    expect(ticks[0]?.anchor).toBe("start");
    expect(ticks.at(-1)?.anchor).toBe("end");
  });

  it("keeps the tick gap's precision when only one label fits", () => {
    const scale = scaleLinear().domain([0.005, 0.01]).range([0, 62]);
    expect(layoutNumericXTicks(scale, 62, context).map((t) => t.label)).toEqual(["0.006"]);
  });

  it("shows the exact decimal when D3 supplies only one tick", () => {
    const scale = scaleLinear().domain([0.001, 0.008]).range([0, 140]);
    expect(layoutNumericXTicks(scale, 140, context).map((t) => t.label)).toEqual(["0.005"]);
  });
});
