import { clsx } from "clsx";
import { ChevronDown, ChevronUp } from "lucide";
import { defineComponent, shallowRef, type PropType } from "vue";
import { baseLegend } from "../../common/react-components";
import { usePageEffect } from "../../vue/effect";
import { style } from "../../vue/style";
import { smallButton } from "../Button/base";
import { drawIcon, icon } from "../Icon/LucideIcon";
import { useSize, type TextMeasure } from "./measure";

const { defaultLegendClasses: styles, names } = baseLegend;
const UP = icon("chevron-up", ChevronUp);
const DOWN = icon("chevron-down", ChevronDown);
/** The color in front of a name, and the space between two of them. */
const INDICATOR = 10;
const GAP = 12;

/**
 * The series of a chart, in one centered row. When they do not all fit, a button shows the rest.
 * Pressing one hides its series, or shows it again.
 */
export const Legend = defineComponent({
  name: "ChartLegend",
  props: {
    items: { type: Array as PropType<{ key: string; color: string }[]>, required: true },
    hidden: { type: Object as PropType<ReadonlySet<string>>, required: true },
    /** The chart's width, 0 until it is known. */
    width: { type: Number, required: true },
    text: { type: Object as PropType<TextMeasure>, required: true },
  },
  emits: {
    toggle: (_: string) => true,
    /** The legend's height, which a chart of a set height leaves free. */
    height: (_: number) => true,
  },
  setup(props, { emit }) {
    const root = shallowRef<HTMLElement>();
    const button = shallowRef<HTMLElement>();
    const buttonWidth = shallowRef(0);
    const expanded = shallowRef(false);
    useSize(
      () => root.value,
      ({ height }) => emit("height", height),
      (el) => el.getBoundingClientRect(),
    );
    // Its own width decides what it says, and "10 more" is wider than "9 more": measured until it
    // stays the same.
    usePageEffect(
      () => [button.value, buttonWidth.value] as const,
      ([el]) => {
        if (el) buttonWidth.value = el.clientWidth;
      },
    );

    /** How many fit in the row next to the button, and at least one. */
    const fitting = () => {
      if (!props.width) return props.items.length;
      let left = props.width - buttonWidth.value;
      let count = 0;
      for (const { key } of props.items) {
        left -= props.text.measureText(key).width + INDICATOR + GAP + (count > 0 ? GAP : 0);
        if (left < 0) break;
        count++;
      }
      return Math.max(count, 1);
    };

    return () => {
      const { items, hidden } = props;
      const count = fitting();
      const more = items.length > count;
      const shown = expanded.value ? items : items.slice(0, count);
      return (
        <div ref={root} class={clsx(styles.root, names.root)}>
          <div
            class={clsx(styles.list, names.list)}
            data-state={expanded.value ? "expanded" : more ? "collapsed" : undefined}
          >
            {shown.map(({ key, color }, i) => (
              <div
                key={`${key}-${i}`}
                class={clsx(styles.item, names.item)}
                data-clickable=""
                style={style({
                  "--_openui-default-legend-item-opacity": hidden.has(key) ? 0.3 : 1,
                })}
                onClick={() => emit("toggle", key)}
              >
                <div
                  class={clsx(styles.indicator, names.indicator)}
                  style={style({ "--_openui-default-legend-indicator-color": color })}
                />
                <div class={clsx(styles.labelContainer, names.labelContainer)}>
                  <span class={clsx(styles.label, names.label)}>{key}</span>
                </div>
              </div>
            ))}
            {more
              ? smallButton(
                  {
                    variant: "tertiary",
                    className: clsx(styles.toggleButton, names.toggleButton),
                    label: expanded.value ? "Show Less" : `${items.length - count} more`,
                    iconRight: drawIcon(
                      expanded.value ? UP : DOWN,
                      24,
                      clsx(styles.toggleIcon, names.toggleIcon),
                    ),
                  },
                  {
                    ref: button,
                    onClick: () => {
                      expanded.value = !expanded.value;
                    },
                  } as object,
                )
              : null}
          </div>
        </div>
      );
    };
  },
});
