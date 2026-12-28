import { clsx } from "clsx";
import { scaleLinear } from "d3-scale";
import { computed, defineComponent, shallowRef, type PropType } from "vue";
import { baseChart, baseScatterChart, layoutNumericXTicks } from "../../common/react-components";
import { style } from "../../vue/style";
import {
  DEFAULT_HEIGHT,
  gridLines,
  MARGIN_TOP,
  MAX_HEIGHT,
  partClass,
  yAxis,
  yAxisWidth,
} from "./axes";
import { useHidden, useHover, type Point } from "./hover";
import { Legend } from "./Legend";
import { useSize, useTextMeasure } from "./measure";
import { Tooltip } from "./Tooltip";

const { scatterChartStyles: styles, names } = baseScatterChart;
const { chartBaseStyles: base, names: baseNames } = baseChart;
const part = partClass(styles, names);
const X_AXIS_HEIGHT = 28;
const DOT = 4;
/** How near to a dot the pointer must be, in px. */
const REACH = 30;

export interface Points {
  name: string;
  points: Point[];
}

/** Dots at two numbers each, in a color for each series. */
export const ScatterChart = defineComponent({
  name: "ScatterChart",
  props: {
    series: { type: Array as PropType<Points[]>, required: true },
    height: Number,
    colors: { type: Array as PropType<string[]>, required: true },
  },
  setup(props) {
    const root = shallowRef<HTMLElement>();
    const width = shallowRef(0);
    const legendHeight = shallowRef(0);
    useSize(
      () => root.value,
      (size) => (width.value = size.width),
    );
    const text = useTextMeasure(() => root.value);
    const all = computed(() => props.series.map(({ name }) => name));
    const { hidden, toggle } = useHidden(() => all.value);
    const visible = computed(() => props.series.filter(({ name }) => !hidden.value.has(name)));
    const color = (name: string) => props.colors[all.value.lastIndexOf(name)] ?? "#000";

    const plot = computed(() => {
      // Hiding a series leaves the axes as they are, so the others stay where they were.
      const points = props.series.flatMap((one) => one.points);
      const extent = (axis: "x" | "y") => {
        let [low, high] = [Infinity, -Infinity];
        for (const { [axis]: value } of points) {
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
        return points.length > 0 ? [low, high] : [0, 100];
      };
      const { height: asked } = props;
      const full = Math.min(asked || DEFAULT_HEIGHT, MAX_HEIGHT);
      const legend = asked === undefined ? 0 : legendHeight.value;
      const height = full - MARGIN_TOP - X_AXIS_HEIGHT - legend;
      const y = scaleLinear().domain(extent("y")).range([height, 0]).nice();
      const axisWidth = yAxisWidth(y, text.value, Math.max(0, height));
      const plotWidth = Math.max(0, width.value - axisWidth);
      const x = scaleLinear().domain(extent("x")).range([0, plotWidth]).nice();
      return { x, y, axisWidth, width: plotWidth, height: Math.max(0, height) };
    });

    const hover = useHover<{ name: string; index: number; point: Point }>();
    const listeners = hover.listeners((at) => {
      const { x, y } = plot.value;
      let nearest: { name: string; index: number; point: Point } | null = null;
      let least = Infinity;
      for (const { name, points } of visible.value)
        for (const [index, point] of points.entries()) {
          const distance = Math.hypot(at.x - x(point.x), at.y - y(point.y));
          if (distance < least) [nearest, least] = [{ name, index, point }, distance];
        }
      return least <= REACH ? nearest : null;
    });

    return () => {
      const empty = !props.series.some(({ points }) => points.length > 0);
      const rootClass = clsx(empty && [base.empty, baseNames.empty], part("root"));
      if (empty)
        return (
          <div ref={root} class={rootClass}>
            <span class={clsx(base.emptyText, baseNames.emptyText)}>No data available</span>
          </div>
        );
      const { x, y, axisWidth, width: plotWidth, height } = plot.value;
      const on = hover.on.value;
      const ticks = layoutNumericXTicks(x, plotWidth, text.value);
      return (
        <div ref={root} class={rootClass}>
          <svg
            class={part("svg")}
            width={width.value}
            height={MARGIN_TOP + height + X_AXIS_HEIGHT}
            role="img"
            aria-label="Scatter chart"
          >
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
              {gridLines(y, plotWidth, height, part)}
              <g class={part("gridVertical")}>
                {ticks.map(({ value, x: at }) => (
                  <line key={value} class={part("gridLine")} x1={at} x2={at} y1={0} y2={height} />
                ))}
              </g>
              <g class={part("dots")}>
                {visible.value.map(({ name, points }) => (
                  <g key={name} class={part("group")}>
                    {points.map((point, i) => (
                      <circle
                        key={i}
                        cx={x(point.x)}
                        cy={y(point.y)}
                        r={on?.name === name && on.index === i ? DOT * 1.5 : DOT}
                        fill={color(name)}
                        class={part("dot")}
                        style={style({
                          "--_openui-scatter-chart-dot-opacity": on && on.name !== name ? 0.3 : 1,
                        })}
                      />
                    ))}
                  </g>
                ))}
              </g>
            </g>
            <g class={part("group")} transform={`translate(${axisWidth}, ${height + MARGIN_TOP})`}>
              <g class={part("xAxis")}>
                {ticks.map(({ value, x: at, label, anchor }) => (
                  <text
                    key={value}
                    class={part("xTick")}
                    x={at}
                    y={X_AXIS_HEIGHT / 2}
                    text-anchor={anchor}
                    dominant-baseline="middle"
                  >
                    {label}
                  </text>
                ))}
              </g>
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
          {on && hover.pointer.value ? (
            <Tooltip
              content={{
                label: on.name,
                items: [
                  { name: "X", value: on.point.x, color: color(on.name) },
                  { name: "Y", value: on.point.y, color: color(on.name) },
                ],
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
