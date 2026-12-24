/**
 * The drawing components as data: their schemas, and the attributes each shape gets. Attributes
 * have React's names (strokeWidth); the component that draws them writes the SVG ones.
 */
import { defineComponent } from "@openuidev/lang-core";
import { z } from "zod/v4";
import { fgText } from "../../shared/props";
import { tokens } from "../../shared/tokens";
import { color, length } from "../schemas";
import { n, ok, opacity, paint, paintAttrs, POINTS } from "./helpers";

export const CircleSchema = z.object({ cx: z.number(), cy: z.number(), r: z.number(), ...paint });
export const Circle = defineComponent({
  name: "Circle",
  props: CircleSchema,
  description: "fill defaults to the text color; with only a stroke it stays unfilled.",
  component: null,
});

export const EllipseSchema = z.object({
  cx: z.number(),
  cy: z.number(),
  rx: z.number(),
  ry: z.number(),
  ...paint,
});
export const Ellipse = defineComponent({
  name: "Ellipse",
  props: EllipseSchema,
  description: "fill defaults to the text color; with only a stroke it stays unfilled.",
  component: null,
});

export const RectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  ...paint,
  rx: z.number().optional(),
});
export const Rect = defineComponent({
  name: "Rect",
  props: RectSchema,
  description:
    "rx rounds the corners; fill defaults to the text color, and with only a stroke it stays unfilled.",
  component: null,
});

export const LineSchema = z.object({
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  stroke: color.optional(),
  strokeWidth: z.number().optional(),
  opacity: z.number().optional(),
});
export const Line = defineComponent({
  name: "Line",
  props: LineSchema,
  description: "Stroked in the text color, 2 wide, unless stroke and strokeWidth are set.",
  component: null,
});

export const PathSchema = z.object({ d: z.string(), ...paint });
export const Path = defineComponent({
  name: "Path",
  props: PathSchema,
  description:
    "d is SVG path data only (M, L, C, A, Z...), else nothing draws; unfilled unless fill is set.",
  component: null,
});

export const PolylineSchema = z.object({
  points: z.string(),
  fill: color.optional(),
  stroke: color.optional(),
  strokeWidth: z.number().optional(),
  opacity: z.number().optional(),
});
export const Polyline = defineComponent({
  name: "Polyline",
  props: PolylineSchema,
  description: 'points like "0,0 10,5 20,0".',
  component: null,
});

export const PolygonSchema = z.object({ points: z.string(), ...paint });
export const Polygon = defineComponent({
  name: "Polygon",
  props: PolygonSchema,
  description:
    'Closed shape; points like "0,0 10,5 20,0". fill defaults to the text color; with only a stroke it stays unfilled.',
  component: null,
});

export const SvgTextSchema = z.object({
  text: z.string(),
  x: z.number(),
  y: z.number(),
  size: z.number().optional(),
  fill: color.optional(),
  anchor: z.enum(["start", "middle", "end"]).optional(),
  weight: z.enum(["normal", "medium", "semibold"]).optional(),
});
export const SvgText = defineComponent({
  name: "SvgText",
  props: SvgTextSchema,
  description: "A text label at x, y; anchor sets which end sits on x.",
  component: null,
});

/** The shapes, in prompt order. Svg's drawable set and the library's list derive from this. */
export const shapeComponents = [Circle, Ellipse, Rect, Line, Path, Polyline, Polygon, SvgText];

/** What a group holds: shapes, so the prompt shows a model what fits. */
export const shapes = z.array(
  z.union(
    shapeComponents.map((shape) => shape.ref) as [
      (typeof shapeComponents)[number]["ref"],
      ...(typeof shapeComponents)[number]["ref"][],
    ],
  ),
);

export const GSchema = z.object({
  children: shapes,
  transform: z.string().optional(),
  opacity: z.number().optional(),
});
export const G = defineComponent({
  name: "G",
  props: GSchema,
  description:
    'Group; transform like "rotate(30 50 50)" or "translate(10 0)"; one with the wrong number of arguments is dropped.',
  component: null,
});

export const SvgSchema = z.object({
  children: z.array(z.union([...shapes.element.options, G.ref])),
  viewBox: z.string(),
  label: z.string().optional(),
  width: length.optional(),
  height: length.optional(),
});
export const Svg = defineComponent({
  name: "Svg",
  props: SvgSchema,
  description:
    "A drawing for steps, parts, mechanisms, diagrams and layouts. Scales to its width; its shapes take expressions, so state can move them. label says in a few words what it shows, for screen readers: always give one.",
  component: null,
});

type Values<T extends { props: z.ZodType }> = z.infer<T["props"]>;

export const circle = (p: Values<typeof Circle>) => ({
  cx: n(p.cx),
  cy: n(p.cy),
  r: Math.max(0, n(p.r) ?? 0),
  ...paintAttrs(p, true),
});

export const ellipse = (p: Values<typeof Ellipse>) => ({
  cx: n(p.cx),
  cy: n(p.cy),
  rx: Math.max(0, n(p.rx) ?? 0),
  ry: Math.max(0, n(p.ry) ?? 0),
  ...paintAttrs(p, true),
});

export const rect = (p: Values<typeof Rect>) => ({
  x: n(p.x),
  y: n(p.y),
  width: Math.max(0, n(p.width) ?? 0),
  height: Math.max(0, n(p.height) ?? 0),
  rx: n(p.rx),
  ...paintAttrs(p, true),
});

export const line = (p: Values<typeof Line>) => ({
  x1: n(p.x1),
  y1: n(p.y1),
  x2: n(p.x2),
  y2: n(p.y2),
  ...paintAttrs(p, false),
});

const PATH = /^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]*$/;
const ARITY: Record<string, number> = {
  m: 2,
  l: 2,
  t: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  a: 7,
  z: 0,
};
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i;
const FLAG = /^[01]/;

/**
 * Whether the last command has whole sets of arguments, so a `d` cut off mid-stream (`A 18 18 0 0 1 24`)
 * draws nothing rather than logging a browser error. An arc's two flags may be written without a
 * separator (`0 01 240 98`), so they are read as single digits.
 */
const complete = (d: string) => {
  const last = d.match(/[mlhvcsqtaz][^mlhvcsqtaz]*$/i)?.[0];
  if (!last) return d.trim() === "";
  const arity = ARITY[last[0]!.toLowerCase()]!;
  let rest = last.slice(1);
  let count = 0;
  for (;;) {
    rest = rest.replace(/^[\s,]+/, "");
    if (!rest) break;
    const slot = count % 7;
    const token = (arity === 7 && (slot === 3 || slot === 4) ? FLAG : NUMBER).exec(rest);
    if (!token) return false;
    rest = rest.slice(token[0].length);
    count++;
  }
  // A trailing "1." or "2e" still parses as a number, but more digits are on their way.
  if (/[.eE+-]$/.test(last.trimEnd())) return false;
  return arity === 0 ? count === 0 : count > 0 && count % arity === 0;
};

export const path = (p: Values<typeof Path>) => {
  const d = ok(p.d, PATH);
  return {
    d: d !== undefined && complete(d) ? d : undefined,
    ...paintAttrs(p, p.fill !== undefined),
  };
};

export const polyline = (p: Values<typeof Polyline>) => ({
  points: ok(p.points, POINTS),
  ...paintAttrs(p, false),
});

export const polygon = (p: Values<typeof Polygon>) => ({
  points: ok(p.points, POINTS),
  ...paintAttrs(p, true),
});

export const svgText = (p: Values<typeof SvgText>) => ({
  x: n(p.x),
  y: n(p.y),
  fontSize: n(p.size) ?? 12,
  fill: fgText(p.fill) ?? "currentColor",
  textAnchor: p.anchor ?? "start",
  fontWeight: p.weight === "semibold" ? 640 : p.weight === "medium" ? 560 : 440,
  fontFamily: tokens.font,
});

// Each transform function with a valid argument count, so a value built from
// state that is not set yet (like "rotate( 90 80)") is dropped, not sent to the DOM.
const TRANSFORM_ARGS: Record<string, number[]> = {
  translate: [1, 2],
  rotate: [1, 3],
  scale: [1, 2],
  skewX: [1],
  skewY: [1],
  matrix: [6],
};

function transform(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 500) return undefined;
  const parts = [...value.matchAll(/\s*([a-zA-Z]+)\(([^()]*)\)\s*/g)];
  if (!parts.length || parts.map((p) => p[0]).join("") !== value) return undefined;
  const valid = parts.every(([, name, args]) => {
    const numbers = args
      .trim()
      .split(/\s*,\s*|\s+/)
      .filter(Boolean);
    return (
      (TRANSFORM_ARGS[name]?.includes(numbers.length) ?? false) &&
      numbers.every((n) => Number.isFinite(Number(n)))
    );
  });
  return valid ? value.trim() : undefined;
}

export const group = (p: Pick<Values<typeof G>, "transform" | "opacity">) => ({
  transform: transform(p.transform),
  opacity: opacity(p.opacity),
});

const VIEW_BOX = /^\s*[-\d.]+(\s*[\s,]\s*[-\d.]+){3}\s*$/;

/** A drawing's viewBox, and the widest it gets without a width: 1.5x the viewBox, at least 280px, so text stays in scale. */
export function drawingSize(viewBoxProp: unknown, width: unknown) {
  const viewBox =
    typeof viewBoxProp === "string" && viewBoxProp.length < 20000 && VIEW_BOX.test(viewBoxProp)
      ? viewBoxProp
      : "0 0 100 100";
  const natural = Number(viewBox.trim().split(/[\s,]+/)[2]);
  return {
    viewBox,
    maxWidth: width == null && natural > 0 ? `${Math.max(280, natural * 1.5)}px` : undefined,
  };
}
