import { clsx } from "clsx";
import { defineComponent, shallowRef, type PropType } from "vue";
import {
  names,
  segmentedControlStyles,
} from "../../common/components/SegmentedControl/segmentedControl.styles";
import type { Choice } from "../../common/lib/options";
import { moveRadio } from "../../common/shared/radioKeys";
import { tokens } from "../../common/shared/tokens";
import { usePageEffect } from "../../vue/effect";
import { optionalBoolean, text } from "../../vue/props";
import { style } from "../../vue/style";
import { Button } from "../Button/Button";
import { useThemeMode } from "../ThemeProvider/ThemeProvider";

/** Scrolls the chosen option clear of the fade (28px) on the side it is hidden. */
function reveal(track: HTMLElement) {
  const chosen = track.querySelector<HTMLElement>('[aria-checked="true"]');
  if (!chosen) return;
  const t = track.getBoundingClientRect();
  const c = chosen.getBoundingClientRect();
  if (c.left < t.left) track.scrollLeft += c.left - t.left - 32;
  else if (c.right > t.right) track.scrollLeft += c.right - t.right + 32;
}

const BY_HAND = ["wheel", "touchstart", "touchmove"];

/** A pill track: a radiogroup whose options are the library's buttons, the chosen one a raised pill. */
export const SegmentedControl = defineComponent({
  name: "SegmentedControl",
  props: {
    options: { type: Array as PropType<Choice[]>, required: true },
    /** The chosen option's value. */
    value: { type: String, required: true },
    /** Fills the width of its column. */
    block: optionalBoolean,
    label: text(),
  },
  emits: { change: (_: string) => true },
  setup(props, { emit }) {
    const mode = useThemeMode();
    const track = shallowRef<HTMLElement>();
    // Options scrolled out of a narrow track: the side they are on fades.
    const more = shallowRef({ start: false, end: false });
    // Wheel or touch scrolling, and its momentum, holds the track where the user left it.
    let handAt = 0;
    const byHand = () => Date.now() - handAt < 1000;
    const hand = () => {
      handAt = Date.now();
    };

    usePageEffect(
      () => [props.options.map((o) => o.label).join("\n")] as const,
      () => {
        const el = track.value;
        if (!el) return;
        let width = el.clientWidth;
        const update = () => {
          if (byHand()) hand();
          // Fades are drawn left and right; a right-to-left track counts scrollLeft from 0 down to -max.
          const max = el.scrollWidth - el.clientWidth;
          const x = getComputedStyle(el).direction === "rtl" ? el.scrollLeft + max : el.scrollLeft;
          const next = { start: x > 1, end: x < max - 1 };
          const { start, end } = more.value;
          if (next.start !== start || next.end !== end) more.value = next;
        };
        const resized = () => {
          if (el.clientWidth !== width && !byHand()) reveal(el);
          width = el.clientWidth;
          update();
        };
        if (!byHand()) reveal(el);
        update();
        el.addEventListener("scroll", update, { passive: true });
        for (const type of BY_HAND) el.addEventListener(type, hand, { passive: true });
        const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resized);
        resize?.observe(el);
        return () => {
          el.removeEventListener("scroll", update);
          for (const type of BY_HAND) el.removeEventListener(type, hand);
          resize?.disconnect();
        };
      },
    );
    usePageEffect(
      () => [props.value] as const,
      () => {
        if (track.value) reveal(track.value);
      },
    );

    return () => {
      const { options, value, block, label } = props;
      const { start, end } = more.value;
      const chosen = options.some((o) => o.value === value);
      return (
        <div
          ref={track}
          class={clsx(
            segmentedControlStyles.root,
            names.root,
            block && [segmentedControlStyles.block, names.block],
            start && end
              ? [segmentedControlStyles.moreBoth, names.moreBoth]
              : start
                ? [segmentedControlStyles.moreStart, names.moreStart]
                : end && [segmentedControlStyles.moreEnd, names.moreEnd],
          )}
          // A canvas pill reads on light; on dark it would sink below its track, so it lifts to a
          // stronger surface.
          style={style({
            ["--_openui-intelligent-segment-fill" as string]:
              mode() === "dark" ? tokens.surfaceStrong : undefined,
          })}
          role="radiogroup"
          aria-label={label?.trim() || options.map((option) => option.label).join(", ")}
          onKeydown={moveRadio}
        >
          {options.map((o, i) => (
            <Button
              key={`${o.value}-${i}`}
              variant="ghost"
              size="sm"
              {...{ role: "radio", tabindex: o.value === value || (!chosen && i === 0) ? 0 : -1 }}
              aria-checked={o.value === value}
              class={clsx(segmentedControlStyles.option, names.option)}
              onClick={() => emit("change", o.value)}
            >
              {() => o.label}
            </Button>
          ))}
        </div>
      );
    };
  },
});
