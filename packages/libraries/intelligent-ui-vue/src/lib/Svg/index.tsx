/** Svg and the shapes drawn inside it: a drawing's parts live with the drawing. */
import type { DefinedComponent } from "@openuidev/lang-core";
import { useIsStreaming, type ComponentRenderProps } from "@openuidev/vue-lang";
import { h, type VNodeChild } from "vue";
import type { $ZodObject } from "zod/v4/core";
import { isElement } from "../../common/lib/schemas";
import * as shapes from "../../common/lib/Svg/shapes";
import { Svg as SvgView, useInSvg } from "../../components/Svg/Svg";
import { svgAttributes } from "../../vue/style";
import { bind } from "../bind";

type Attributes = Record<string, string | number | undefined>;

/**
 * Draws a shape. Outside an Svg (straight in a Col, say) it would be an unknown HTML element and
 * draw nothing, so there it gets its own small drawing, on the 0 to 100 grid shapes usually use.
 */
const shape = <T extends $ZodObject>(
  definition: DefinedComponent<T, null>,
  tag: string,
  attributes: (props: ComponentRenderProps<T>["props"]) => Attributes,
  content?: (p: Readonly<ComponentRenderProps<T>>) => VNodeChild,
) =>
  bind(definition, (p) => {
    const inSvg = useInSvg();
    const draw = () => h(tag, svgAttributes(attributes(p.props)), content && [content(p)]);
    return () =>
      inSvg ? (
        draw()
      ) : (
        <SvgView viewBox="0 0 100 100" width={160}>
          {draw}
        </SvgView>
      );
  });

const G = shape(shapes.G, "g", shapes.group, (p) => p.renderNode(p.props.children));

const DRAWABLE = new Set([...shapes.shapeComponents.map((one) => one.name), G.name]);
const drawable = (node: unknown) =>
  isElement(node) && DRAWABLE.has(String((node as { typeName?: string }).typeName));

const Svg = bind(shapes.Svg, (p) => {
  const streaming = useIsStreaming();
  return () => {
    const { children, viewBox, label, width, height } = p.props;
    // A viewBox streams in through wrong values ("0 0 240 16"); the label after it shows it is whole.
    const whole = !streaming.value || label !== undefined;
    // Page components given to a drawing show below it: inside an <svg> they would draw nothing.
    const nodes = (Array.isArray(children) ? children : []) as unknown[];
    const rest = nodes.filter((node) => !drawable(node));
    return (
      <>
        {whole ? (
          <SvgView viewBox={viewBox} label={label} width={width} height={height}>
            {() => p.renderNode(nodes.filter(drawable))}
          </SvgView>
        ) : null}
        {rest.length ? p.renderNode(rest) : null}
      </>
    );
  };
});

export const svgComponents = [
  Svg,
  shape(shapes.Circle, "circle", shapes.circle),
  shape(shapes.Ellipse, "ellipse", shapes.ellipse),
  shape(shapes.Rect, "rect", shapes.rect),
  shape(shapes.Line, "line", shapes.line),
  shape(shapes.Path, "path", shapes.path),
  shape(shapes.Polyline, "polyline", shapes.polyline),
  shape(shapes.Polygon, "polygon", shapes.polygon),
  shape(shapes.SvgText, "text", shapes.svgText, (p) => String(p.props.text ?? "")),
  G,
];
