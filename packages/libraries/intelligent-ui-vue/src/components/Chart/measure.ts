import { shallowRef } from "vue";
import { observeResize } from "../../common/react-components";
import { usePageEffect } from "../../vue/effect";
import { useIntelligentTheme } from "../ThemeProvider/ThemeProvider";

type Size = { width: number; height: number };

/**
 * Reports an element's size once it is drawn, and whenever it changes. A change is reported with the
 * next frame: a page that changes while the browser hands out sizes makes it report an error.
 */
export function useSize(
  element: () => HTMLElement | undefined,
  report: (size: Size) => void,
  first: (element: HTMLElement) => Size = ({ clientWidth, clientHeight }) => ({
    width: clientWidth,
    height: clientHeight,
  }),
) {
  usePageEffect(
    () => [element()] as const,
    ([el]) => {
      if (!el) return;
      report(first(el));
      let frame = 0;
      const stop = observeResize(el, (entries) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => report(entries[entries.length - 1].contentRect));
      });
      return () => {
        cancelAnimationFrame(frame);
        stop();
      };
    },
  );
}

/** Measures text in the font of the axes: a canvas, as far as the label helpers need one. */
export type TextMeasure = CanvasRenderingContext2D;

/** Before the page is there, text has no width. */
const measureWith = (
  font: string,
  measureText = (_: string) => ({ width: 0 }) as Pick<TextMetrics, "width">,
) => ({ font, measureText }) as TextMeasure;

/**
 * Measures text as the axes in `element` write it. The font is read from the CSS that styles them,
 * so it is right under any theme, and read again when the theme changes or a web font arrives.
 */
export function useTextMeasure(element: () => HTMLElement | undefined) {
  const theme = useIntelligentTheme();
  const measure = shallowRef(measureWith('400 12px/1.25 "Inter", sans-serif'));
  usePageEffect(
    () => [element(), theme?.mode.value, theme?.overrides.value] as const,
    ([el]) => {
      if (!el) return;
      const read = () => {
        const css = getComputedStyle(el);
        const font = css.getPropertyValue("--openui-text-label-xs").trim() || "400 12px/1.25 Inter";
        const context = document.createElement("canvas").getContext("2d");
        if (!context) return void (measure.value = measureWith(font));
        context.font = font;
        context.letterSpacing =
          css.getPropertyValue("--openui-text-label-xs-letter-spacing").trim() || "-0.01em";
        // A canvas forgets the line height of its font, so the font is kept beside it.
        measure.value = measureWith(font, (text) => context.measureText(text));
      };
      read();
      // Not every browser has it for a page's own fonts; nor do tests.
      const { fonts } = document;
      fonts?.addEventListener("loadingdone", read);
      return () => fonts?.removeEventListener("loadingdone", read);
    },
  );
  return measure;
}
