import { clsx } from "clsx";
import { arc, pie, type PieArcDatum } from "d3-shape";
import { computed, defineComponent, onMounted, shallowRef, watch, type PropType } from "vue";
import { basePieChart, baseStackedLegend } from "../../common/react-components";
import { style } from "../../vue/style";
import { partClass } from "./axes";
import { useHover, wantsStillness } from "./hover";
import { useSize } from "./measure";
import { StackedLegend, type LegendRow } from "./StackedLegend";
import { Tooltip } from "./Tooltip";

const { pieChartStyles: styles, names } = basePieChart;
const { stackedLegendStyles: layout, names: layoutNames } = baseStackedLegend;
const part = partClass(styles, names);
/** From this width the chart and its legend sit side by side. */
const SIDE_BY_SIDE = 400;
/** A donut: a band in the slices' colors, around a pale ring with a small hole. */
const BAND = 0.9;
const HOLE = 0.28;
const GAP = (0.5 * Math.PI) / 180;
/** How far the slice pointed at moves outwards, in px. */
const POP = 8;

export type Slice = LegendRow;

/** Outwards from the middle of a slice. A slice that is the whole circle has no such way. */
function outwards({ startAngle, endAngle }: PieArcDatum<Slice>) {
  if (endAngle - startAngle >= 2 * Math.PI - 1e-9) return { x: 0, y: 0 };
  const middle = (startAngle + endAngle) / 2;
  return { x: Math.sin(middle) * POP, y: -Math.cos(middle) * POP };
}

/** A pie or donut, with its slices listed next to it or, when narrow, under it. */
export const PieChart = defineComponent({
  name: "PieChart",
  props: {
    /** The largest first. */
    slices: { type: Array as PropType<Slice[]>, required: true },
    donut: { type: Boolean, required: true },
    /** Whether the panel at the pointer shows a slice's share rather than its value. */
    percent: { type: Boolean, required: true },
  },
  setup(props) {
    const frame = shallowRef<HTMLElement>();
    const root = shallowRef<HTMLElement>();
    const frameWidth = shallowRef(0);
    const width = shallowRef(0);
    useSize(
      () => frame.value,
      (size) => (frameWidth.value = size.width),
    );
    useSize(
      () => root.value,
      (size) => (width.value = size.width),
    );

    const hidden = shallowRef<ReadonlySet<string>>(new Set());
    const toggle = (key: string) => {
      const next = new Set(hidden.value);
      if (!next.delete(key)) {
        if (props.slices.length - next.size <= 1) return;
        next.add(key);
      }
      hidden.value = next;
    };
    // New data forgets the slices it no longer has, and never leaves the chart without any.
    watch(
      () => props.slices,
      (slices) => {
        const kept = [...hidden.value].filter((key) => slices.some((slice) => slice.key === key));
        if (kept.length >= slices.length) kept.length = 0;
        if (kept.length < hidden.value.size) hidden.value = new Set(kept);
      },
    );
    const visible = computed(() => props.slices.filter(({ key }) => !hidden.value.has(key)));

    const hover = useHover<number>();
    const moving = shallowRef(false);
    onMounted(() => (moving.value = !wantsStillness()));
    const listed = shallowRef<string | null>(null);
    /** The slice that stands out: the one pointed at, in the chart or in the legend. */
    const active = computed(() => {
      if (hover.on.value !== null) return hover.on.value;
      const index = visible.value.findIndex(({ key }) => key === listed.value);
      return index < 0 ? null : index;
    });
    const point = (key: string | null) => {
      listed.value = key;
    };

    const arcs = computed(() =>
      pie<Slice>()
        .value(({ value }) => value)
        .sort(null)
        .padAngle(props.donut ? GAP : 0)(visible.value),
    );

    const draw = (size: number) => {
      const outer = size * 0.45;
      const inner = props.donut ? outer * BAND : 0;
      const ring = (from: number, to: number) =>
        props.donut
          ? arc<PieArcDatum<Slice>>().innerRadius(from).outerRadius(to).padRadius(outer)
          : arc<PieArcDatum<Slice>>().innerRadius(from).outerRadius(to);
      const paths = {
        slice: ring(inner, outer),
        track: ring(inner * HOLE, inner),
        whole: ring(inner * HOLE, outer),
      };
      return arcs.value.map((data, i) => {
        const on = active.value === i;
        const look = style({
          "--_openui-pie-chart-slice-fill-opacity":
            active.value === null ? undefined : on ? 1 : 0.4,
          "--_openui-pie-chart-slice-filter": on ? "brightness(1.08)" : undefined,
          "--_openui-pie-chart-slice-transition": "fill-opacity 0.2s ease, filter 0.2s ease",
        });
        const { x, y } = on ? outwards(data) : { x: 0, y: 0 };
        return (
          <g key={`${data.data.key}-${i}`} class={part("group")}>
            {/* Under the pointer, and stays where it is while the slice moves. */}
            <path
              class={part("hitbox")}
              d={paths.whole(data)!}
              fill="transparent"
              style={style({ "--_openui-pie-chart-hitbox-pointer-events": "all" })}
              onMousemove={(event) => {
                hover.move(i, event);
                point(data.data.key);
              }}
              onMouseleave={() => {
                hover.leave();
                point(null);
              }}
            />
            <g
              class={part("group")}
              style={style({
                "--_openui-pie-chart-group-pointer-events": "none",
                transform: `translate(${x}px, ${y}px)`,
                transition: moving.value ? "transform 0.15s ease-out" : undefined,
              })}
            >
              {props.donut ? (
                <path d={paths.track(data)!} class={part("track")} style={look} />
              ) : null}
              <path
                d={paths.slice(data)!}
                fill={data.data.color}
                class={part("slice")}
                style={look}
              />
            </g>
          </g>
        );
      });
    };

    return () => {
      const beside = frameWidth.value >= SIDE_BY_SIDE;
      const size = Math.max(150, Math.min(500, width.value || 300, 300));
      const on = hover.on.value === null ? undefined : visible.value[hover.on.value];
      const total = visible.value.reduce((sum, { value }) => sum + value, 0);
      return (
        <div
          ref={frame}
          class={clsx(layout.layout, layoutNames.layout)}
          data-orientation={beside ? "horizontal" : "vertical"}
        >
          <div class={clsx(layout.chart, layoutNames.chart)}>
            <div
              ref={root}
              class={clsx(
                part("root"),
                names.variant[props.donut ? "donut" : "pie"],
                names.appearance.circular,
              )}
            >
              <div class={part("svgWrapper")}>
                <svg
                  class={part("svg")}
                  width={size}
                  height={size}
                  viewBox={`0 0 ${size} ${size}`}
                  role="img"
                  aria-label="Pie chart"
                >
                  <g class={part("group")} transform={`translate(${size / 2}, ${size / 2})`}>
                    <g class={part("group")}>{draw(size)}</g>
                  </g>
                </svg>
              </div>
              {on && hover.pointer.value ? (
                <Tooltip
                  content={{
                    label: on.key,
                    items: [
                      {
                        name: on.key,
                        value: on.missing
                          ? "No data"
                          : props.percent
                            ? `${total === 0 ? 0 : ((on.value / total) * 100).toFixed(1)}%`
                            : on.value,
                        color: on.color,
                      },
                    ],
                  }}
                  pointer={hover.pointer.value}
                  gliding={hover.gliding.value}
                />
              ) : null}
            </div>
          </div>
          <div class={clsx(layout.legend, layoutNames.legend)}>
            <StackedLegend
              rows={props.slices}
              hidden={hidden.value}
              active={listed.value}
              width={beside ? undefined : frameWidth.value}
              onToggle={toggle}
              onPoint={point}
            />
          </div>
        </div>
      );
    };
  },
});
