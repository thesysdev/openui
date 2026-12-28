import { clsx } from "clsx";
import type { ScaleLinear } from "d3-scale";
import {
  createAxisTickFormatter,
  measureYAxisWidthForTickCounts,
  parseLineHeight,
  truncateToWidth,
} from "../../common/react-components";
import type { TextMeasure } from "./measure";

/** Space above the plot, for the topmost number. */
export const MARGIN_TOP = 10;
export const DEFAULT_HEIGHT = 296;
/** Without an end, a height like 1e999 would ask for numbers and lines without end too. */
export const MAX_HEIGHT = 10_000;
/** Space between two labels, and the narrowest one still worth reading. */
const LABEL_GAP = 8;
const MIN_LABEL_WIDTH = 40;

export type YScale = ScaleLinear<number, number>;

/** The class of one part of a chart: the rules it has, and its name for an app's own CSS. */
export type PartClass<Name extends string = string> = (part: Name) => string;

export const partClass =
  <Name extends string>(
    styles: Partial<Record<string, string>>,
    names: Record<Name, string | object>,
  ): PartClass<Name> =>
  (part) =>
    clsx(styles[part], names[part] as string);

/** About how many numbers fit an axis this high, one every 40px. */
export const tickCount = (height: number) => Math.max(2, Math.floor(height / 40));

/**
 * The width of the y axis' numbers. How many there are follows from the height of the plot, and how
 * many decimals they have from that, so the widest set for heights from `min` to `max` counts.
 */
export const yAxisWidth = (scale: YScale, text: TextMeasure, min: number, max = min) =>
  measureYAxisWidthForTickCounts(scale, tickCount(min), tickCount(max), text);

/** The numbers of the y axis, right next to the plot. */
export function yAxis(
  scale: YScale,
  width: number,
  height: number,
  part: PartClass<"yAxis" | "yTick">,
) {
  const ticks = scale.ticks(tickCount(height));
  const format = createAxisTickFormatter(ticks);
  return (
    <g class={part("yAxis")}>
      {ticks.map((tick) => (
        <text
          key={tick}
          class={part("yTick")}
          x={width - 8}
          y={scale(tick)}
          text-anchor="end"
          dominant-baseline="middle"
        >
          {format(tick)}
        </text>
      ))}
    </g>
  );
}

/** A line across the plot at each number of the y axis. Zero stands out when there are values below. */
export function gridLines(
  scale: YScale,
  width: number,
  height: number,
  part: PartClass<"grid" | "gridLine">,
) {
  const negative = scale.domain()[0] < 0;
  return (
    <g class={part("grid")}>
      {scale.ticks(tickCount(height)).map((tick) => (
        <line
          key={tick}
          class={part("gridLine")}
          data-zero={negative && tick === 0 ? "" : undefined}
          x1={0}
          x2={width}
          y1={scale(tick)}
          y2={scale(tick)}
        />
      ))}
    </g>
  );
}

/**
 * How the names of the categories fit under the plot, each on one line: all of them, or every n-th
 * when a category is too narrow for a few letters. `slot` is the width of one category.
 */
export function fitLabels(labels: string[], slot: number, text: TextMeasure) {
  const height = Math.max(parseLineHeight(text.font) + 13, 30);
  if (labels.length === 0 || slot <= 0) return { every: 1, width: slot, height };
  let widest = 0;
  for (const label of labels) widest = Math.max(widest, text.measureText(label).width);
  const needed = Math.min(widest, MIN_LABEL_WIDTH) + LABEL_GAP;
  const every = Math.min(labels.length, Math.max(1, Math.ceil(needed / slot)));
  return { every, width: slot * every - LABEL_GAP, height };
}

/**
 * The names of the categories. One that does not fit is cut short, and shows in full on hover. None
 * reaches past the plot, nor is moved into its neighbour's place.
 */
export function categoryLabels(
  labels: string[],
  center: (label: string) => number,
  fit: ReturnType<typeof fitLabels>,
  plotWidth: number,
  text: TextMeasure,
  part: PartClass<"xAxis" | "hitTarget" | "xTick" | "tickLine">,
  group: string,
) {
  return (
    <g class={part("xAxis")}>
      {labels.map((label, i) => {
        if (i % fit.every !== 0) return null;
        const at = center(label);
        const left = Math.max(0, at - fit.width / 2);
        const right = Math.min(plotWidth, at + fit.width / 2);
        const shown = truncateToWidth(text, label, right - left);
        const half = text.measureText(shown).width / 2;
        const x = Math.min(Math.max(at, left + half), right - half);
        const cut = shown.endsWith("…");
        return (
          <g key={`${label}-${i}`} class={group}>
            {cut ? <title>{label}</title> : null}
            {cut ? (
              <rect
                class={part("hitTarget")}
                x={left}
                y={0}
                width={right - left}
                height={fit.height}
                fill="transparent"
              />
            ) : null}
            <text
              x={x}
              y={4}
              text-anchor="middle"
              dominant-baseline="hanging"
              class={part("xTick")}
            >
              <tspan class={part("tickLine")} x={x} dy={0} dominant-baseline="hanging">
                {shown}
              </tspan>
            </text>
          </g>
        );
      })}
    </g>
  );
}
