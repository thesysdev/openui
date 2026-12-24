import { clsx } from "clsx";
import { scaleBand, scaleLinear, scalePoint } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { computed, defineComponent, onMounted, shallowRef, type PropType } from "vue";
import { seriesIn, type Row } from "../../common/lib/Chart/data";
import {
  baseAreaChart,
  baseBarChart,
  baseLineChart,
  roundedBarPath,
} from "../../common/react-components";
import { useUniqueId } from "../../vue/id";
import { style } from "../../vue/style";
import {
  categoryLabels,
  DEFAULT_HEIGHT,
  fitLabels,
  gridLines,
  MARGIN_TOP,
  MAX_HEIGHT,
  partClass,
  yAxis,
  yAxisWidth,
} from "./axes";
import { useHidden, useHover } from "./hover";
import { Legend } from "./Legend";
import { useSize, useTextMeasure } from "./measure";
import { Tooltip } from "./Tooltip";

type Kind = "bar" | "line" | "area";

/** One series in one category: where it starts and ends, in the numbers of the y axis. */
interface Mark {
  from: number;
  to: number;
  /** Whether the row has a value. */
  drawn: boolean;
  /** Whether it is the end of its stack, whose corners are round. */
  outer: boolean;
}

const MAX_BAR_WIDTH = 16;
const BAR_RADIUS = 4;
/** Bars at least this high and wide have a thin line down their middle. */
const LINED = { height: 8, width: 3, inset: 6 };
/** Lines may reach a little past the plot's edges. */
const OVERFLOW = 6;

/**
 * The marks of each series, by row. Stacked bars go up from zero with what is positive and down with
 * what is negative; a stacked area adds each value to the total below it.
 */
function marksOf(rows: Row[], series: string[], stack: Kind | undefined): Mark[][] {
  const value = (row: Row, key: string) => row[key] as number | null;
  if (!stack)
    return series.map((key) =>
      rows.map((row) => ({
        from: 0,
        to: value(row, key) ?? 0,
        drawn: value(row, key) !== null,
        outer: true,
      })),
    );
  const marks: Mark[][] = series.map(() => []);
  for (const [r, row] of rows.entries()) {
    let up = 0;
    let down = 0;
    const last: { up?: Mark; down?: Mark } = {};
    for (const [s, key] of series.entries()) {
      const amount = value(row, key) ?? 0;
      const below = stack === "bar" && amount < 0;
      const from = below ? down : up;
      const to = from + amount;
      if (below) down = to;
      else up = to;
      const mark: Mark = { from, to, drawn: value(row, key) !== null, outer: false };
      if (to !== from) last[below ? "down" : "up"] = mark;
      marks[s][r] = mark;
    }
    for (const mark of [last.up, last.down]) if (mark) mark.outer = true;
  }
  return marks;
}

/** The runs of rows that have a value, as first and last. */
function runsOf(drawn: boolean[]): [number, number][] {
  const runs: [number, number][] = [];
  for (const [i, on] of drawn.entries()) {
    if (!on) continue;
    if (drawn[i - 1]) runs.at(-1)![1] = i;
    else runs.push([i, i]);
  }
  return runs;
}

const LOOKS = {
  bar: { styles: baseBarChart.barChartStyles, names: baseBarChart.names },
  line: { styles: baseLineChart.lineChartStyles, names: baseLineChart.names },
  area: { styles: baseAreaChart.areaChartStyles, names: baseAreaChart.names },
};
const NAME = { bar: "Bar chart", line: "Line chart", area: "Area chart" };

/**
 * Bars, lines or areas over categories. All of them fit in the width there is. Each kind is a
 * component of its own: a chart that changes its kind is another chart.
 */
const cartesianChart = (kind: Kind) =>
  defineComponent({
    name: `${kind[0].toUpperCase()}${kind.slice(1)}Chart`,
    props: {
      rows: { type: Array as PropType<Row[]>, required: true },
      category: { type: String, required: true },
      stacked: { type: Boolean, required: true },
      height: Number,
      /** One for each series there is in `rows`. */
      colors: { type: Array as PropType<string[]>, required: true },
    },
    setup(props) {
      const { styles, names } = LOOKS[kind];
      const part = partClass<string>(styles, names as Record<string, string | object>);
      const id = useUniqueId();
      const root = shallowRef<HTMLElement>();
      const width = shallowRef(0);
      const legendHeight = shallowRef(0);
      useSize(
        () => root.value,
        (size) => (width.value = size.width),
      );
      const text = useTextMeasure(() => root.value);
      const ready = shallowRef(false);
      onMounted(() => (ready.value = true));

      const all = computed(() => seriesIn(props.rows, props.category));
      const { hidden, toggle } = useHidden(() => all.value);
      const series = computed(() => all.value.filter((key) => !hidden.value.has(key)));
      const color = (key: string) => props.colors[all.value.indexOf(key)] ?? "#000";
      const labels = computed(() => props.rows.map((row) => String(row[props.category])));
      const marks = computed(() =>
        marksOf(props.rows, series.value, props.stacked ? kind : undefined),
      );

      const plot = computed(() => {
        const { height: asked } = props;
        const full =
          asked === undefined ? DEFAULT_HEIGHT : Math.min(asked, MAX_HEIGHT) - legendHeight.value;
        const room = Math.max(0, full - MARGIN_TOP);
        let [low, high] = [0, 0];
        for (const { from, to } of marks.value.flat()) {
          low = Math.min(low, from, to);
          high = Math.max(high, from, to);
        }
        const y = scaleLinear().domain([low, high]).nice();
        // Before it is on the page nothing can be measured, and a server must draw the same.
        const axisWidth =
          ready.value && series.value.length > 0 ? yAxisWidth(y, text.value, room / 2, room) : 40;
        const plotWidth = Math.max(0, width.value - axisWidth);
        const slot = labels.value.length > 0 ? plotWidth / labels.value.length : 0;
        const fit = fitLabels(labels.value, slot, text.value);
        const height = Math.max(0, full - MARGIN_TOP - fit.height);
        y.range([height, 0]);
        return { full, y, axisWidth, width: plotWidth, slot, fit, height };
      });

      /** Bars have a band for each category; lines and areas a point in the middle of it. */
      const band = computed(() =>
        scaleBand<string>()
          .domain(labels.value)
          .range([0, plot.value.width])
          .paddingInner(0.2)
          .paddingOuter(0.1),
      );
      const point = computed(() => {
        const { slot, width } = plot.value;
        return scalePoint<string>()
          .domain(labels.value)
          .range([slot / 2, width - slot / 2]);
      });
      const categories = computed(() => (kind === "bar" ? band.value : point.value).domain());
      const x = (row: number) => point.value(labels.value[row]) ?? 0;

      const hover = useHover<number>();
      const listeners = hover.listeners(({ x: at }) => {
        if (kind === "bar") {
          const step = band.value.step();
          if (step === 0) return 0;
          const index = Math.floor((at - band.value.paddingOuter() * step) / step);
          return Math.max(0, Math.min(categories.value.length - 1, index));
        }
        let nearest = 0;
        let least = Infinity;
        for (const [i, name] of categories.value.entries()) {
          const distance = Math.abs(at - (point.value(name) ?? 0));
          if (distance < least) [nearest, least] = [i, distance];
        }
        return nearest;
      });
      /** The row pointed at, while the chart still has it. */
      const row = () => {
        const { value } = hover.on;
        return value !== null && value < props.rows.length ? value : null;
      };
      const variables = (values: Record<string, string | number>) =>
        Object.fromEntries(
          Object.entries(values).map(([name, value]) => [
            `--_openui-${kind}-chart-group-${name}`,
            value,
          ]),
        );
      /** What follows the pointer fades where it is, and glides on from there. */
      const follower = (visible: boolean, at: [number, number] | undefined) =>
        style({
          ...variables({
            opacity: visible ? 1 : 0,
            transition: `opacity 0.12s ease${
              hover.gliding.value ? ", transform 0.15s ease-out" : ""
            }`,
          }),
          transform: at && `translate(${at[0]}px, ${at[1]}px)`,
        });

      const bars = () => {
        const { y, height } = plot.value;
        const grouped = !props.stacked || series.value.length === 0;
        // Next to each other in the band of their category, or on top of each other in all of it.
        const inner = scaleBand<number>()
          .domain(series.value.map((_, i) => i))
          .range([0, band.value.bandwidth()])
          .padding(0.05);
        const space = grouped ? inner.bandwidth() : band.value.bandwidth();
        const barWidth = Math.min(space, MAX_BAR_WIDTH);
        const bar = (s: number, r: number) => {
          const { from, to, outer } = marks.value[s][r];
          const left =
            (band.value(labels.value[r]) ?? 0) +
            (grouped ? (inner(s) ?? 0) : 0) +
            (space - barWidth) / 2;
          const top = Math.min(y(from), y(to));
          const barHeight = Math.abs(y(to) - y(from));
          const negative = to < 0 ? "" : undefined;
          const round = outer ? BAR_RADIUS : 0;
          const middle = left + barWidth / 2;
          return (
            <g key={grouped ? series.value[s] : r} class={names.group}>
              <path
                data-negative={negative}
                class={part("bar")}
                d={roundedBarPath(
                  left,
                  top,
                  barWidth,
                  barHeight,
                  to < 0 ? [0, 0, round, round] : [round, round, 0, 0],
                )}
                fill={color(series.value[s])}
              />
              {barHeight >= LINED.height && barWidth >= LINED.width ? (
                <line
                  data-negative={negative}
                  class={part("internalLine")}
                  x1={middle}
                  y1={top + LINED.inset}
                  x2={middle}
                  y2={top + barHeight - LINED.inset}
                  stroke="rgba(255, 255, 255, 0.3)"
                  stroke-width={1}
                  stroke-linecap="round"
                />
              ) : null}
            </g>
          );
        };
        const at = hover.last.value === null ? undefined : labels.value[hover.last.value];
        return [
          <g
            class={part("group")}
            style={follower(row() !== null, [at === undefined ? 0 : (band.value(at) ?? 0), 0])}
          >
            <rect
              class={part("hoverHighlight")}
              x={0}
              y={0}
              width={band.value.bandwidth()}
              height={height}
              rx={4}
            />
          </g>,
          <g class={part("bars")}>
            {grouped
              ? labels.value.map((label, r) => (
                  <g key={`${label}-${r}`} class={names.group}>
                    {series.value.map((_, s) => bar(s, r))}
                  </g>
                ))
              : series.value.map((key, s) => (
                  <g key={key} class={names.group}>
                    {labels.value.map((_, r) => bar(s, r))}
                  </g>
                ))}
          </g>,
        ];
      };

      const lines = () => {
        const { y } = plot.value;
        const isArea = kind === "area";
        const rowsAt = labels.value.map((_, r) => r);
        return [
          <g class={part(isArea ? "areas" : "lines")}>
            {series.value.map((key, s) => {
              const mine = marks.value[s];
              const runs = runsOf(mine.map(({ drawn }) => drawn));
              // Bands on top of each other share their points, so where a value is missing, the band
              // is there, without height, and is not shown. Without a stack there is a gap.
              const defined = (r: number) => props.stacked || mine[r].drawn;
              const edge = line<number>()
                .defined(defined)
                .x(x)
                .y((r) => y(mine[r].to))
                .curve(curveMonotoneX)(rowsAt);
              const clip = props.stacked ? `${id}-shown-${all.value.indexOf(key)}` : undefined;
              const clipPath = clip && `url(#${clip})`;
              return (
                <g key={key} class={names.group}>
                  {clip ? (
                    <defs>
                      <clipPath id={clip}>
                        {runs
                          .filter(([first, last]) => first !== last)
                          .map(([first, last], i) => (
                            <rect
                              key={i}
                              x={x(first) - 1}
                              y={-1e5}
                              width={x(last) - x(first) + 2}
                              height={2e5}
                            />
                          ))}
                      </clipPath>
                    </defs>
                  ) : null}
                  {isArea ? (
                    <path
                      class={part("areaPath")}
                      d={
                        area<number>()
                          .defined(defined)
                          .x(x)
                          .y0((r) => y(mine[r].from))
                          .y1((r) => y(mine[r].to))
                          .curve(curveMonotoneX)(rowsAt) ?? ""
                      }
                      fill={`url(#${id}-fade-${all.value.indexOf(key)})`}
                      clip-path={clipPath}
                    />
                  ) : null}
                  <path
                    class={part(isArea ? "areaLine" : "line")}
                    d={edge ?? ""}
                    fill="none"
                    stroke={color(key)}
                    stroke-width={2}
                    clip-path={clipPath}
                  />
                  {dots(
                    // A value between two gaps has no line, so it is a dot.
                    runs.filter(([first, last]) => first === last).map(([first]) => first),
                    (r) => (
                      <circle
                        key={r}
                        cx={x(r)}
                        cy={y(mine[r].to)}
                        r={3}
                        fill={color(key)}
                        class={part("dot")}
                      />
                    ),
                  )}
                </g>
              );
            })}
          </g>,
          <g class={part("crosshair")}>
            {series.value.map((key, s) => {
              const now = row();
              const last = hover.last.value;
              const mark = last === null ? undefined : marks.value[s][last];
              return (
                <g
                  key={key}
                  class={part("group")}
                  style={follower(
                    now !== null && marks.value[s][now].drawn,
                    mark?.drawn ? [x(last!), y(mark.to)] : undefined,
                  )}
                >
                  <circle cx={0} cy={0} r={4} class={part("activeDotOuter")} />
                  <circle cx={0} cy={0} r={2} fill={color(key)} class={part("activeDotInner")} />
                </g>
              );
            })}
          </g>,
        ];
      };
      const dots = (rows: number[], dot: (row: number) => unknown) =>
        rows.length > 0 ? (
          <g {...(kind === "line" && { class: names.group })}>{rows.map(dot)}</g>
        ) : null;

      /** An area fades towards zero, which is above it when it has nothing over zero. */
      const fades = () =>
        series.value.map((key, s) => {
          const below = !props.stacked && marks.value[s].every(({ to }) => to <= 0);
          return (
            <linearGradient
              key={key}
              class={part("gradient")}
              id={`${id}-fade-${all.value.indexOf(key)}`}
              x1="0"
              y1={below ? "1" : "0"}
              x2="0"
              y2={below ? "0" : "1"}
            >
              <stop class={part("stop")} offset="5%" stop-color={color(key)} stop-opacity={0.6} />
              <stop class={part("stop")} offset="95%" stop-color={color(key)} stop-opacity={0} />
            </linearGradient>
          );
        });

      return () => {
        const { full, y, axisWidth, width: plotWidth, fit, height } = plot.value;
        const { bandwidth } = band.value;
        const now = row();
        const variant = names.variant as Record<string, string>;
        return (
          <div
            ref={root}
            class={clsx(
              part("root"),
              variant[kind === "bar" ? (props.stacked ? "stacked" : "grouped") : "natural"],
              kind === "area" && props.stacked && baseAreaChart.names.stacked.true,
            )}
            data-openui-chart={kind}
          >
            <svg
              class={part("svg")}
              role="img"
              aria-label={NAME[kind]}
              width={axisWidth + plotWidth}
              height={full}
              data-overflow="visible"
            >
              <defs class={part("defs")}>
                <clipPath class={part("clip")} id={`${id}-plot`}>
                  <rect
                    class={part("clipRect")}
                    y={-OVERFLOW}
                    width={plotWidth}
                    height={height + OVERFLOW}
                  />
                </clipPath>
                {kind === "area" ? fades() : null}
              </defs>
              <g class={part("group")} transform={`translate(0, ${MARGIN_TOP})`}>
                {yAxis(y, axisWidth, height, part)}
              </g>
              <g
                class={part("group")}
                transform={`translate(${axisWidth}, ${MARGIN_TOP})`}
                {...listeners}
              >
                <rect
                  class={part("hitTarget")}
                  width={plotWidth}
                  height={height}
                  fill="transparent"
                />
                <g class={part("group")} clip-path={`url(#${id}-plot)`}>
                  {gridLines(y, plotWidth, height, part)}
                  {kind === "bar" ? bars() : lines()}
                </g>
              </g>
              <g
                class={part("group")}
                transform={`translate(${axisWidth}, ${height + MARGIN_TOP})`}
              >
                {categoryLabels(
                  categories.value,
                  (label) =>
                    kind === "bar"
                      ? (band.value(label) ?? 0) + bandwidth() / 2
                      : (point.value(label) ?? 0),
                  fit,
                  plotWidth,
                  text.value,
                  part,
                  names.group,
                )}
              </g>
            </svg>
            <Legend
              items={all.value.map((key) => ({ key, color: color(key) }))}
              hidden={hidden.value}
              width={width.value}
              text={text.value}
              onToggle={toggle}
              onHeight={(next) => (legendHeight.value = next)}
            />
            {now !== null && hover.pointer.value ? (
              <Tooltip
                content={{
                  label: labels.value[now],
                  items: series.value.map((key) => ({
                    name: key,
                    value: props.rows[now][key] ?? "No data",
                    color: color(key),
                  })),
                }}
                pointer={hover.pointer.value}
                gliding={hover.gliding.value}
              />
            ) : null}
          </div>
        );
      };
    },
  });

export const CARTESIAN = {
  bar: cartesianChart("bar"),
  line: cartesianChart("line"),
  area: cartesianChart("area"),
};
