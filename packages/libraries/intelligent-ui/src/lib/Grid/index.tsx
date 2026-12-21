"use client";

import { defineComponent } from "@openuidev/react-lang";
import { Grid as GridView } from "../../components/Grid";
import { isElement } from "../schemas";
import { GridSchema } from "./schema";

export * from "./schema";

// Cards three or more across get too narrow on a phone, so they drop columns as minChildWidth does.
const CARD_MIN = 140;
const cardsOnly = (children: unknown) =>
  Array.isArray(children) &&
  children.length > 0 &&
  children.every((c) => isElement(c) && c.typeName === "Card");

export const Grid = defineComponent({
  name: "Grid",
  props: GridSchema,
  description:
    "Equal columns, 1 to 12 (default 2). With minChildWidth (px), columns drop on narrow screens.",
  component: ({ props, renderNode }) => (
    <GridView
      columns={props.columns}
      gap={props.gap}
      minChildWidth={
        props.minChildWidth ??
        ((props.columns ?? 2) >= 3 && cardsOnly(props.children) ? CARD_MIN : undefined)
      }
    >
      {renderNode(props.children)}
    </GridView>
  ),
});
