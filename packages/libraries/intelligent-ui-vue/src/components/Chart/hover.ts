import { onDeactivated, shallowRef, type ShallowRef } from "vue";
import { safeMatchMedia } from "../../common/react-components";

export type Point = { x: number; y: number };

/** Whether the reader has asked their system for less movement. Only on the page. */
export const wantsStillness = () => !!safeMatchMedia("(prefers-reduced-motion: reduce)")?.matches;

/** Where the pointer is in a part of a drawing, in the drawing's own units. */
function pointIn(element: SVGGraphicsElement, { clientX, clientY }: MouseEvent | Touch): Point {
  const matrix = element.getScreenCTM?.();
  if (matrix) {
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x, y };
  }
  const { left, top } = element.getBoundingClientRect();
  return { x: clientX - left, y: clientY - top };
}

/**
 * What the pointer is on in a chart, and where it is on the screen. What marks the place glides
 * from one to the next. Leaving hides it where it was, and the next time it starts at its place.
 */
export function useHover<T>() {
  const on: ShallowRef<T | null> = shallowRef(null);
  /** The place last pointed at. */
  const last: ShallowRef<T | null> = shallowRef(null);
  const pointer = shallowRef<Point>();
  const gliding = shallowRef(false);

  function move(to: T | null, { clientX: x, clientY: y }: MouseEvent | Touch) {
    gliding.value = to !== null && on.value !== null && !wantsStillness();
    if (to !== null) last.value = to;
    on.value = to;
    pointer.value = { x, y };
  }
  function leave() {
    on.value = null;
    pointer.value = undefined;
  }
  // A page that <KeepAlive> puts away stays mounted, and the tooltip is not inside it.
  onDeactivated(leave);

  /** Listeners for the whole plot, given what is at a point of it. */
  const listeners = (at: (point: Point) => T | null) => ({
    onMousemove: (event: MouseEvent) =>
      move(at(pointIn(event.currentTarget as SVGGraphicsElement, event)), event),
    onMouseleave: leave,
    onTouchmove: (event: TouchEvent) => {
      const touch = event.touches[0];
      if (touch) move(at(pointIn(event.currentTarget as SVGGraphicsElement, touch)), touch);
    },
    onTouchend: leave,
  });
  return { on, last, pointer, gliding, move, leave, listeners };
}

/** The series a reader has switched off in the legend. One always stays. */
export function useHidden(series: () => string[]) {
  const hidden = shallowRef<ReadonlySet<string>>(new Set());
  const toggle = (key: string) => {
    const next = new Set(hidden.value);
    if (!next.delete(key)) {
      // Only those the chart still has: its data may have changed since.
      const all = series();
      if (all.filter((name) => next.has(name)).length >= all.length - 1) return;
      next.add(key);
    }
    hidden.value = next;
  };
  return { hidden, toggle };
}
