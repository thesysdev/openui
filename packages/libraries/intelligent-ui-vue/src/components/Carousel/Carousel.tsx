import { clsx } from "clsx";
import { ChevronLeft, ChevronRight } from "lucide";
import { defineComponent, onBeforeUnmount, onMounted, shallowRef, type SlotsType } from "vue";
import { carouselStyles, names } from "../../common/components/Carousel/carousel.styles";
import { baseCarousel, observeResize } from "../../common/react-components";
import { usePageEffect } from "../../vue/effect";
import { style } from "../../vue/style";
import { drawIcon, icon } from "../Icon/LucideIcon";
import { roundIconButton } from "../IconButton/base";

const { carouselStyles: base, names: baseNames } = baseCarousel;
const ARROWS = {
  left: icon("chevron-left", ChevronLeft),
  right: icon("chevron-right", ChevronRight),
};

type Side = keyof typeof ARROWS;
const isRtl = (element: Element) => getComputedStyle(element).direction === "rtl";

/** Scrolls the track by one item to the left or right of the screen. */
function scroll(track: HTMLElement, side: Side) {
  const items = [...track.children] as HTMLElement[];
  if (items.length === 0) return;
  // Right to left, scrollLeft runs from 0 down to negative: step by one item's width instead.
  if (isRtl(track)) {
    const [a, b] = items.map((item) => item.getBoundingClientRect()) as [DOMRect, DOMRect?];
    const step = b ? Math.abs(a.left - b.left) : a.width;
    track.scrollBy({ left: (side === "left" ? -1 : 1) * step, behavior: "smooth" });
    return;
  }
  // Half a pixel of rounding must not hide the item that sits at the start.
  const edge = track.getBoundingClientRect().left - 1;
  const visible = items.findIndex((item) => item.getBoundingClientRect().left >= edge);
  // Scrolled to the far right, the last item is the current one.
  const current = visible === -1 ? items.length - 1 : visible;
  const target =
    side === "left" ? Math.max(0, current - 1) : Math.min(items.length - 1, current + 1);
  track.scrollTo({ left: items[target].offsetLeft, behavior: "smooth" });
}

/**
 * A row that scrolls and snaps, with arrows and a fade at an edge that hides more. Items are bare
 * frames, so the child (Flashcard, Image, Card, ...) sets the look and one Carousel covers every
 * kind.
 */
export const Carousel = defineComponent({
  name: "Carousel",
  props: {
    /** How many items there are. */
    count: { type: Number, required: true },
    /** Each item's width in px, 80 to 640 (default 240). */
    itemWidth: Number,
    /** Space between items in 4px steps. */
    gap: Number,
  },
  slots: Object as SlotsType<{ item: number }>,
  setup(props, { slots }) {
    const track = shallowRef<HTMLElement>();
    const hidden = shallowRef({ left: false, right: false });
    const measure = () => {
      const el = track.value;
      if (!el) return;
      const { scrollLeft, offsetWidth, scrollWidth } = el;
      const next = isRtl(el)
        ? { left: Math.ceil(-scrollLeft) + offsetWidth < scrollWidth, right: scrollLeft < -0.5 }
        : { left: scrollLeft > 0, right: Math.ceil(scrollLeft) + offsetWidth < scrollWidth };
      const { left, right } = hidden.value;
      if (next.left !== left || next.right !== right) hidden.value = next;
    };
    let stop: (() => void) | undefined;
    onMounted(() => {
      const el = track.value!;
      measure();
      const stopResize = observeResize(el, measure);
      const changed = new MutationObserver(measure);
      changed.observe(el, { childList: true, subtree: true });
      stop = () => {
        stopResize();
        changed.disconnect();
      };
    });
    onBeforeUnmount(() => stop?.());

    // Right to left, the left arrow is the one that moves forward. Streamed, the first item
    // arrives after the carousel, so the direction is read once it is there.
    const rtl = shallowRef(false);
    usePageEffect(
      () => [props.count > 0] as const,
      () => {
        const first = track.value?.firstElementChild;
        if (first) rtl.value = isRtl(first);
      },
    );

    const arrow = (side: Side) => (
      // At the end one arrow takes the other's place. With a key it is a new button after the old
      // one is gone, so that Tab goes to it next.
      <div key={side} class={clsx(base.button, baseNames.button, base[side], baseNames[side])}>
        {roundIconButton(
          {
            icon: drawIcon(ARROWS[side], 16),
            variant: "secondary",
            className: side === "left" ? baseNames.previous : baseNames.next,
          },
          {
            onClick: () => track.value && scroll(track.value, side),
            "aria-label": (side === "left") === rtl.value ? "Next" : "Previous",
          },
        )}
      </div>
    );

    return () => {
      const width = Math.min(640, Math.max(80, props.itemWidth ?? 240));
      const { left, right } = hidden.value;
      return (
        <div
          class={clsx(
            base.root,
            baseNames.root,
            base.variant.card,
            baseNames.variant.card,
            baseNames.showButtons.true,
            carouselStyles.root,
            names.root,
          )}
        >
          <div
            ref={track}
            class={clsx(base.content, baseNames.content, carouselStyles.track, names.track)}
            style={style(props.gap != null ? { gap: Math.max(0, props.gap) * 4 } : {})}
            data-mask={left ? (right ? "both" : "left") : right ? "right" : "none"}
            onScroll={measure}
          >
            {Array.from({ length: props.count }, (_, i) => (
              <div key={i} class={clsx(carouselStyles.item, names.item)} style={style({ width })}>
                {slots.item?.(i)}
              </div>
            ))}
          </div>
          {[left && arrow("left"), right && arrow("right")].filter(Boolean)}
        </div>
      );
    };
  },
});
