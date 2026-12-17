"use client";

import { defineComponent } from "@openuidev/react-lang";
import { Row as RowView } from "../../components/Row";
import { isElement } from "../schemas";
import { RowSchema } from "./schema";

export * from "./schema";

// Only a sequence of numbered markers uses dividers as horizontal connectors.
// Other rows (including numeric data) keep vertical separators.
function isStepRow(children: unknown) {
  if (!Array.isArray(children) || children.length < 3 || children.length % 2 === 0) return false;
  return children.every((child, index) => {
    if (!isElement(child)) return false;
    if (index % 2) return child.typeName === "Divider";
    let marker = child;
    if (child.typeName === "Box" && child.props.radius === "full") {
      const contents = child.props.children;
      if (!Array.isArray(contents) || contents.length !== 1 || !isElement(contents[0]))
        return false;
      marker = contents[0];
    }
    return marker.typeName === "Text" && marker.props.text === String(index / 2 + 1);
  });
}

export const Row = defineComponent({
  name: "Row",
  props: RowSchema,
  description: "Horizontal layout; items are vertically centered.",
  component: ({ props, renderNode }) => (
    <RowView
      data-steps={isStepRow(props.children) || undefined}
      gap={props.gap}
      align={props.align}
      justify={props.justify}
      wrap={props.wrap}
    >
      {renderNode(props.children)}
    </RowView>
  ),
});
