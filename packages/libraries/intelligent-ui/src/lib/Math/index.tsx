"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { MathBlock as MathView } from "../../components/Math";
import { str } from "../../shared/text";
import { MathSchema } from "./schema";

export * from "./schema";

export const MathBlock = defineComponent({
  name: "Math",
  props: MathSchema,
  description:
    'LaTeX formula, e.g. Math("E = mc^2"); inline true to sit in a Text list. Double every backslash: Math("\\\\frac{1}{2}").',
  component: function MathBlockView({ props }) {
    const streaming = useIsStreaming();
    return <MathView tex={str(props.tex)} inline={props.inline} streaming={streaming} />;
  },
});
