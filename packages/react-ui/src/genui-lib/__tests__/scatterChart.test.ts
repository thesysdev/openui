import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { ScatterChart as ScatterChartComponent } from "../../components/Charts";
import { ScatterChart } from "../Charts/ScatterChart";

const render = (props: Record<string, unknown>) =>
  ScatterChart.component({ props, renderNode: () => null } as never) as ReactElement<
    Record<string, unknown>
  >;

const datasets = [{ name: "Players", points: [{ x: 180, y: 75 }] }];

describe("ScatterChart", () => {
  it("passes xLabel and yLabel to the chart as axis labels", () => {
    const element = render({ datasets, xLabel: "Height (cm)", yLabel: "Weight (kg)" });

    expect(element.type).toBe(ScatterChartComponent);
    expect(element.props["xAxisLabel"]).toBe("Height (cm)");
    expect(element.props["yAxisLabel"]).toBe("Weight (kg)");
  });

  it("leaves the axis labels unset when they are omitted", () => {
    const element = render({ datasets });

    expect(element.props["xAxisLabel"]).toBeUndefined();
    expect(element.props["yAxisLabel"]).toBeUndefined();
  });

  it("skips a point until both coordinates have streamed in", () => {
    // `Point(2, ` mid-stream: y has not arrived yet.
    const element = render({
      datasets: [
        {
          name: "Deals",
          points: [{ x: 1, y: 20 }, { x: 2 }, { x: 3, y: 30 }, { props: { x: 4, y: null } }],
        },
      ],
    });

    expect(element.props["data"]).toEqual([
      {
        name: "Deals",
        data: [
          { x: 1, y: 20 },
          { x: 3, y: 30 },
        ],
      },
    ]);
  });

  it("never passes NaN coordinates to the chart", () => {
    const element = render({
      datasets: [
        {
          name: "A",
          points: [
            { x: "abc", y: 1 },
            { x: 1, y: "" },
            { x: "2", y: "0" },
          ],
        },
      ],
    });

    expect(element.props["data"]).toEqual([{ name: "A", data: [{ x: 2, y: 0 }] }]);
  });

  it("keeps a point whose z is missing or not a number, without a z", () => {
    const element = render({
      datasets: [
        {
          name: "A",
          points: [
            { x: 1, y: 2, z: 5 },
            { x: 3, y: 4, z: null },
            { x: 5, y: 6, z: "big" },
          ],
        },
      ],
    });

    expect(element.props["data"]).toEqual([
      {
        name: "A",
        data: [
          { x: 1, y: 2, z: 5 },
          { x: 3, y: 4 },
          { x: 5, y: 6 },
        ],
      },
    ]);
  });
});
