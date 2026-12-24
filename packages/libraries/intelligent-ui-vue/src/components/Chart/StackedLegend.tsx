import { clsx } from "clsx";
import { ChevronDown, ChevronUp } from "lucide";
import { defineComponent, onUpdated, shallowRef, type PropType } from "vue";
import { baseStackedLegend, observeResize } from "../../common/react-components";
import { usePageEffect } from "../../vue/effect";
import { style } from "../../vue/style";
import { smallButton } from "../Button/base";
import { drawIcon, icon } from "../Icon/LucideIcon";
import { roundIconButton } from "../IconButton/base";

const { stackedLegendStyles: styles, names } = baseStackedLegend;
const UP = icon("chevron-up", ChevronUp);
const DOWN = icon("chevron-down", ChevronDown);
/** Under a chart, more rows than this wait behind a button. */
const LIMIT = 6;
const ROW_HEIGHT = 32;

export interface LegendRow {
  key: string;
  value: number;
  color: string;
  missing: boolean;
}

/**
 * The slices of a pie, one a row, each with its share of what is shown. Next to the chart the list
 * scrolls; under it, a button shows the rest. Pointing at a row marks its slice, and pressing it
 * hides the slice, or shows it again.
 */
export const StackedLegend = defineComponent({
  name: "ChartStackedLegend",
  props: {
    rows: { type: Array as PropType<LegendRow[]>, required: true },
    hidden: { type: Object as PropType<ReadonlySet<string>>, required: true },
    active: { type: String as PropType<string | null>, default: null },
    /** The width under a chart; left out next to one. */
    width: Number,
  },
  emits: { toggle: (_: string) => true, point: (_: string | null) => true },
  setup(props, { emit }) {
    const list = shallowRef<HTMLElement>();
    const showAll = shallowRef(false);
    const scroll = shallowRef({ any: false, up: false, down: false });
    const under = () => props.width !== undefined;

    const measure = () => {
      const el = list.value;
      if (!el || under()) return;
      const { scrollTop, scrollHeight, clientHeight } = el;
      const next = {
        any: scrollHeight > clientHeight,
        up: scrollTop > 0,
        down: scrollTop < scrollHeight - clientHeight - 1,
      };
      const { any, up, down } = scroll.value;
      if (next.any !== any || next.up !== up || next.down !== down) scroll.value = next;
    };
    usePageEffect(
      () => [list.value, under()] as const,
      ([el]) => {
        if (!el) return;
        measure();
        return observeResize(el, measure);
      },
    );
    onUpdated(measure);

    const scrollBy = (rows: number) => {
      const height = list.value?.firstElementChild?.getBoundingClientRect().height || ROW_HEIGHT;
      list.value?.scrollBy({ top: rows * height, behavior: "smooth" });
    };
    const arrow = (label: string, drawing: typeof UP, rows: number, disabled: boolean) =>
      roundIconButton(
        {
          icon: drawIcon(drawing, 24),
          variant: "secondary",
          size: "extra-small",
          shape: "square",
          className: clsx(styles.scrollButton, names.scrollButton),
        },
        { "aria-label": label, disabled, onClick: () => scrollBy(rows) },
      );

    return () => {
      const { rows, hidden, active, width } = props;
      const total = rows
        .filter(({ key, missing }) => !hidden.has(key) && !missing)
        .reduce((sum, { value }) => sum + value, 0);
      const share = ({ value, missing }: LegendRow) =>
        missing ? "No data" : `${(total > 0 ? (value / total) * 100 : 0).toFixed(1)}%`;
      const shown = under() && !showAll.value ? rows.slice(0, LIMIT) : rows;
      return (
        <div
          class={clsx(styles.root, names.root)}
          style={style({ width: width ? `${width}px` : "100%" })}
        >
          {!under() && scroll.value.any ? (
            <div class={clsx(styles.header, names.header)}>
              <div class={clsx(styles.headerTitle, names.headerTitle)}>{rows.length} labels</div>
              <div class={clsx(styles.headerButtons, names.headerButtons)}>
                {arrow("Scroll legend up", UP, -1, !scroll.value.up)}
                {arrow("Scroll legend down", DOWN, 1, !scroll.value.down)}
              </div>
            </div>
          ) : null}
          <div ref={list} class={clsx(styles.list, names.list)} onScroll={measure}>
            {shown.map((row, i) => (
              <div
                key={`${row.key}-${i}`}
                class={clsx(styles.item, names.item)}
                data-state={active === row.key ? "active" : undefined}
                data-clickable=""
                style={style({
                  "--_openui-stacked-legend-item-opacity": hidden.has(row.key) ? 0.3 : 1,
                })}
                onMouseenter={() => emit("point", row.key)}
                onMouseleave={() => emit("point", null)}
                onClick={() => emit("toggle", row.key)}
              >
                <div class={clsx(styles.label, names.label)}>
                  <div class={clsx(styles.colorContainer, names.colorContainer)}>
                    <div
                      class={clsx(styles.color, names.color)}
                      style={style({ "--_openui-stacked-legend-item-color": row.color })}
                    />
                  </div>
                  <div class={clsx(styles.labelText, names.labelText)}>{row.key}</div>
                </div>
                <div class={clsx(styles.value, names.value)}>{share(row)}</div>
              </div>
            ))}
          </div>
          {under() && rows.length > LIMIT
            ? smallButton(
                {
                  variant: "secondary",
                  className: clsx(styles.showMore, names.showMore),
                  label: showAll.value ? "Show less" : "Show more",
                },
                {
                  onClick: () => {
                    showAll.value = !showAll.value;
                  },
                },
              )
            : null}
        </div>
      );
    };
  },
});
