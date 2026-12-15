"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useState } from "react";
import { z } from "zod/v4";
import { Svg as SvgView } from "../../components/Svg";
import { isElement, length } from "../schemas";
import { G, shapeComponents, shapes } from "./G";

// The viewBox streams in last and passes through wrong values ("0 0 240 16"): wait for it to settle.
function useSettledWhileStreaming(viewBox: string): string | null {
  const streaming = useIsStreaming();
  const [settled, setSettled] = useState<string | null>(streaming ? null : viewBox);
  useEffect(() => {
    if (!streaming) return;
    const timer = setTimeout(() => setSettled(viewBox), 250);
    return () => clearTimeout(timer);
  }, [viewBox, streaming]);
  return streaming ? settled : viewBox;
}

const DRAWABLE = new Set([...shapeComponents.map((shape) => shape.name), G.name]);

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
  component: function SvgBinding({ props, renderNode }) {
    const viewBox = useSettledWhileStreaming(props.viewBox);
    // Page components given to a drawing show below it: inside an <svg> they would draw nothing.
    const nodes = (Array.isArray(props.children) ? props.children : []) as unknown[];
    const drawable = (node: unknown) =>
      isElement(node) && DRAWABLE.has(String((node as { typeName?: string }).typeName));
    const rest = nodes.filter((node) => !drawable(node));
    return (
      <>
        {viewBox === null ? null : (
          <SvgView viewBox={viewBox} label={props.label} width={props.width} height={props.height}>
            {renderNode(nodes.filter(drawable))}
          </SvgView>
        )}
        {rest.length ? renderNode(rest) : null}
      </>
    );
  },
});
