const numberTickFormatter = (value: number) => {
  if (typeof value === "number") {
    const absValue = Math.abs(value);

    if (absValue >= 1e12) {
      return (value / 1e12).toFixed(absValue >= 10e12 ? 0 : 1) + "T";
    } else if (absValue >= 1e9) {
      return (value / 1e9).toFixed(absValue >= 10e9 ? 0 : 1) + "B";
    } else if (absValue >= 1e6) {
      return (value / 1e6).toFixed(absValue >= 10e6 ? 0 : 1) + "M";
    } else if (absValue >= 1e3) {
      return (value / 1e3).toFixed(absValue >= 10e3 ? 0 : 1) + "K";
    } else {
      if (value % 1 !== 0) {
        return value.toFixed(2);
      }
      return value.toString();
    }
  }
  return String(value);
};

const createAxisTickFormatter = (ticks: number[]): ((value: number) => string) => {
  const [first, second] = ticks;
  if (first === undefined || second === undefined) return numberTickFormatter;

  const gap = Math.abs(second - first);
  if (!Number.isFinite(gap) || gap === 0) return numberTickFormatter;

  // Account for rounding in the subtraction, e.g. 0.3 - 0.2 is just below 0.1.
  const roundingError = Math.max(Math.abs(first), Math.abs(second)) * Number.EPSILON;
  const precision = Math.max(0, -Math.floor(Math.log10(gap + roundingError)));

  return (value) => {
    if (value === 0 || Math.abs(value) >= 1000) return numberTickFormatter(value);
    return precision <= 100 ? value.toFixed(precision) : value.toString();
  };
};

const DEFAULT_MIN_Y_AXIS_WIDTH = 20;
const DEFAULT_MAX_Y_AXIS_WIDTH = 200;
const DEFAULT_Y_AXIS_PADDING = 10;

const measureYAxisWidth = (
  ticks: number[],
  context: CanvasRenderingContext2D,
  options?: { minWidth?: number; maxWidth?: number; padding?: number },
): number => {
  const minWidth = options?.minWidth ?? DEFAULT_MIN_Y_AXIS_WIDTH;
  const maxWidth = options?.maxWidth ?? DEFAULT_MAX_Y_AXIS_WIDTH;
  const padding = options?.padding ?? DEFAULT_Y_AXIS_PADDING;

  const formatTick = createAxisTickFormatter(ticks);
  let maxTextWidth = 0;
  for (const tick of ticks) {
    const w = context.measureText(formatTick(tick)).width;
    if (w > maxTextWidth) maxTextWidth = w;
  }

  return Math.max(minWidth, Math.min(maxWidth, Math.ceil(maxTextWidth) + padding));
};

/**
 * Width for a y-axis whose tick count is only known as a range.
 *
 * The axis draws `scale.ticks(count)` and the count follows the chart height,
 * which is not always settled when the width is needed. A different count can
 * mean a different tick gap, and the gap sets how many decimals the labels
 * carry, so the width must fit the widest set the axis can end up drawing.
 */
const measureYAxisWidthForTickCounts = (
  scale: { ticks: (count?: number) => number[] },
  minCount: number,
  maxCount: number,
  context: CanvasRenderingContext2D,
): number => {
  const from = Math.min(minCount, maxCount);
  const to = Math.max(minCount, maxCount);
  let width = 0;
  for (let count = from; count <= to; count++) {
    width = Math.max(width, measureYAxisWidth(scale.ticks(count), context));
  }
  return width;
};

export {
  createAxisTickFormatter,
  measureYAxisWidth,
  measureYAxisWidthForTickCounts,
  numberTickFormatter,
};
