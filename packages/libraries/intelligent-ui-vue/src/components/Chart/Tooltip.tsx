import { clsx } from "clsx";
import { defineComponent, shallowRef, Teleport, type PropType } from "vue";
import { baseChartTooltip, tooltipNumberFormatter } from "../../common/react-components";
import { usePageEffect } from "../../vue/effect";
import { style } from "../../vue/style";
import { useIntelligentTheme } from "../ThemeProvider/ThemeProvider";
import type { Point } from "./hover";

const { portalTooltipStyles: styles, names } = baseChartTooltip;

export interface TooltipContent {
  label: string;
  items: { name: string; value: number | string; color: string }[];
}

/** Space between the pointer and the panel, and between the panel and the screen's edge. */
const GAP = 20;
const EDGE = 8;
/** More series than this are cut to the first few. */
const MANY = 10;
const FEW = 5;

/**
 * Next to the pointer: to its right and below, or on the other side where the screen ends. A panel
 * that fits nowhere stays on the screen's left and top edges.
 */
function place({ x, y }: Point, { offsetWidth, offsetHeight }: HTMLElement): Point {
  // Without the scroll bar, which a window's own size includes.
  const { clientWidth, clientHeight } = document.documentElement;
  const right = x + GAP + offsetWidth <= clientWidth || x - GAP - offsetWidth < 0;
  const below = y + offsetHeight <= clientHeight || y - offsetHeight < 0;
  const top = below ? y : y - offsetHeight;
  return {
    x: right ? x + GAP : x - GAP - offsetWidth,
    y: Math.max(EDGE, Math.min(top, clientHeight - EDGE - offsetHeight)),
  };
}

/** What a chart shows about the place the pointer is on. */
export const Tooltip = defineComponent({
  name: "ChartTooltip",
  props: {
    content: { type: Object as PropType<TooltipContent>, required: true },
    pointer: { type: Object as PropType<Point>, required: true },
    /** Whether the panel glides to its next place. */
    gliding: { type: Boolean, required: true },
  },
  setup(props) {
    const theme = useIntelligentTheme();
    const panel = shallowRef<HTMLElement>();
    const at = shallowRef<Point>();
    usePageEffect(
      () => [panel.value, props.pointer, props.content] as const,
      ([el, pointer]) => {
        if (el) at.value = place(pointer, el);
      },
    );
    return () => {
      const { label, items } = props.content;
      const shown = items.length > MANY ? items.slice(0, FEW) : items;
      const layout = items.length <= 2 ? "two-items" : "multiple";
      return (
        <Teleport to="body">
          <div
            ref={panel}
            class={clsx(styles.portal, names.portal, theme?.portalClass)}
            data-positioned={at.value ? "" : undefined}
            style={style({
              "--_openui-chart-tooltip-position": "fixed",
              transform: `translate(${at.value?.x ?? 0}px, ${at.value?.y ?? 0}px)`,
              transition:
                at.value && props.gliding
                  ? "opacity 0.12s ease, transform 0.12s ease-out"
                  : undefined,
            })}
          >
            <div class={clsx(styles.root, names.root)}>
              <div class={clsx(styles.label, names.label)}>{label}</div>
              <div class={clsx(styles.separator, names.separator)} />
              <div class={clsx(styles.content, names.content)}>
                {shown.map(({ name, value, color }, i) => (
                  <div
                    key={`${name}-${i}`}
                    class={clsx(styles.item, names.item)}
                    data-layout={layout}
                  >
                    <div
                      class={clsx(styles.indicator, names.indicator)}
                      data-layout={layout}
                      style={style({ "--_openui-chart-tooltip-indicator-color": color })}
                    />
                    <div class={clsx(styles.valueWrapper, names.valueWrapper)} data-layout={layout}>
                      <div class={clsx(styles.contentLabel, names.contentLabel)}>
                        <span class={clsx(styles.labelText, names.labelText)}>{name}</span>
                      </div>
                      <span class={clsx(styles.value, names.value)}>
                        {typeof value === "number" ? tooltipNumberFormatter(value) : value}
                      </span>
                    </div>
                    <div
                      class={clsx(styles.separator, names.separator)}
                      data-last={i === shown.length - 1 ? "" : undefined}
                    />
                  </div>
                ))}
              </div>
              {shown.length < items.length
                ? [
                    <div class={clsx(styles.separator, names.separator)} />,
                    <div class={clsx(styles.viewMore, names.viewMore)}>
                      Click to view all {items.length - shown.length}
                    </div>,
                  ]
                : null}
            </div>
          </div>
        </Teleport>
      );
    };
  },
});
